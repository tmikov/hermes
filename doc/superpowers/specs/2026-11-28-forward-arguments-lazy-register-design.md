# Forwarding `arguments` more than once: test the lazy register

Date: 2026-11-28. Issue: dz 01a20f11-e9f4. Builds on
`2026-11-24-jit-forward-arguments-design.md`, which made the forward
cheap in JIT code and listed this as a non-goal ("Functions that forward
twice").

## Problem

`f.apply(x, arguments)` compiles to a guarded fast path,
`CallBuiltin HermesBuiltin.applyArguments`, which copies the caller's
arguments straight from the frame and never creates the `arguments`
object. The compiler emits it only when the `arguments` object has one
user (`lib/Optimizer/Scalar/LowerBuiltinCalls.cpp:301-304`). Two
consequences:

1. **A function that forwards twice gets no fast path.** In Box2D, 53 of
   the 135 forwarding functions have this shape:

   ```js
   K.b2X.apply(this, arguments);
   this.constructor === K && this.b2X.apply(this, arguments)
   ```

   A throwaway compiler with the one-user rule dropped (unsound, used
   only to bound the gain) gave about x1.10 on Box2D, x86-64 Release,
   JIT, HV64. The machine was busy during that run; the number is a
   bound to confirm, not a result.

2. **The one-user rule is unsound in a loop.** One user can execute
   more than once. The first execution's slow path hands the object to a
   user-defined `apply`, which can change it; the second execution takes
   the fast path and forwards the frame, not the changed object:

   ```js
   function show() { print(Array.prototype.join.call(arguments, ",")); }
   function mut() {}
   mut.apply = function (t, a) { a[0] = 42; };
   function fwd(fs) {
     for (var i = 0; i < fs.length; ++i)
       fs[i].apply(this, arguments);
   }
   fwd([mut, show]);
   ```

   `-O0` prints `42`; `-O` prints the original first argument (the
   array). Checked on 83f7c2034 with `cmake-build-x86jit/bin/hermes`.

## How it works today

All line numbers are at 83f7c2034.

**The value.** IRGen creates one `CreateArgumentsInst` per function that
mentions `arguments`. It is an ordinary object value until lowering.

**The fast path, in the optimizer.** `LowerBuiltinCallsOptimized` runs
once, early in the `-O` pipeline, before Mem2Reg
(`lib/Optimizer/PassManager/Pipeline.cpp:60-62`). For a `CallInst` whose
callee is a property load named `apply`, with three arguments (`this`
and two more), whose last argument is the `CreateArgumentsInst` and that
instruction has one user, it splits the block
(`LowerBuiltinCalls.cpp:301-342`):

```
BranchIfBuiltin functionPrototypeApply, callee, fastBB, slowBB
fastBB: CallBuiltin applyArguments(callInst->getThis(), arg 1)
slowBB: the original call
newBB:  phi(fast, slow)
```

The pass does not check `new.target`. The lowering variant of the pass
(`createLowerBuiltinCalls`, `run(F, false)`, `LowerBuiltinCalls.cpp:412`)
does not emit fast paths, so `-O0` has none.

**Laziness, at lowering.** `LowerArgumentsArray`
(`lib/BCGen/HBC/Passes.cpp:365-470`) runs in both backends' lowering
pipelines (`lib/BCGen/HBC/LoweringPipelines.cpp:69`,
`lib/BCGen/SH/SH.cpp:2764`), for every optimization level. It replaces
`CreateArgumentsInst` with a stack slot, the lazy register, initialized
to `undefined` (`Passes.cpp:375-378`), and rewrites each user:

| User | Becomes | Passes.cpp |
|---|---|---|
| load of `"length"` from `arguments` | `LIRGetArgumentsLength(LoadStack slot)` | 392-397 |
| any other property load from `arguments` | `LIRGetArgumentsPropByVal(prop, slot)` | 398-409 |
| phi | a new block on that edge with `LIRReifyArguments(slot)` | 418-446 |
| anything else | `LIRReifyArguments(slot)` before the user; the operand becomes `UnionNarrowTrusted(LoadStack slot)` | 447-463 |

**At run time** (`lib/VM/Interpreter.cpp`): `ReifyArguments` creates the
object only if the register is `undefined` (2632-2653).
`GetArgumentsLength` reads the frame's count while the register is
`undefined` (2572-2579). `GetArgumentsPropByVal` reads the frame while
the register is `undefined` and the index is in range (2603-2612);
otherwise it calls a slow path (2616-2623) that may reify into the
register. That slow path still avoids reifying for a key that converts
to an array index in range, for an out-of-range array index whose
property is absent or resolves to an inherited data property, and for a
computed `"length"` (211-243). It reifies for an index that resolves to
an accessor and for every key that is neither an index nor `"length"`,
such as `arguments.callee` (245-254).

**Order at lowering.** In HBC, `LowerCalls` runs before
`LowerArgumentsArray` (`LoweringPipelines.cpp:62,69`) and turns a
`CallInst` with an `undefined` new.target and few arguments into an
`HBCCallNInst` (`lib/BCGen/Lowering.cpp:341-349`). In SH, calls are
still `CallInst` at that point (`SH.cpp:2761-2764`; SH lowers calls
after register allocation). `CallBuiltinInst` is not a `CallInst`
(`Lowering.cpp:316`), so `LowerCalls` leaves it alone. After
`LowerArgumentsArray` both pipelines run `DedupReifyArguments`,
`LoadConstants`, and, when optimizing, code motion, CSE and DCE
(`LoweringPipelines.cpp:70-87`, `SH.cpp:2765-2786`); HBC also runs
`LowerCondBranch`.

**Block order.** HBC emits blocks in reverse post-order
(`lib/BCGen/HBC/ISel.cpp:2654-2659`), so the position of a new block in
the function's list does not decide the bytecode layout.

## The invariant behind the fast path

The fast path forwards the frame's arguments. That equals forwarding the
`arguments` object exactly while nobody has seen the object, because
only someone who has it can change it. The lazy register records this:
it is `undefined` until the object is created, and the only writers are
`ReifyArguments` and the slow path of `GetArgumentsPropByVal`.

So the condition for the fast path is "the lazy register is
`undefined`". The one-user rule approximated it statically and got loops
wrong.

## Goals

- A function may contain any number of `f.apply(x, arguments)` sites and
  any other uses of `arguments`; each site takes the fast path exactly
  when the lazy register is still `undefined` and `f.apply` is the
  builtin.
- The loop bug above is fixed.
- A function that contains no `try` and whose only use of `arguments`
  is one forward outside any loop (RayTrace's wrapper, the async
  function wrappers in `lib/InternalJavaScript`) compiles to the same
  instructions as today. With a `try` anywhere in the function the
  forward gains the register test; see "When the test is dropped".
- Both backends (HBC and SH) get the change; they share the pass.

## Non-goals

- Changing where laziness lives. It stays in `LowerArgumentsArray`, in
  lowering, with the `LIR` instruction names (decided in the design
  conversation: the pass is mandatory and must run after the optimizer,
  which is what the lowering pipeline is).
- Moving `hbc::LowerArgumentsArray` to the shared `lib/BCGen/Lowering.cpp`.
- A value-returning reify instruction or any other way of letting
  Mem2Reg see the lazy register.
- The `f.call(...)` fast path; it stays in `LowerBuiltinCalls`.
- `-O0`: no fast path, as today.
- The VM, the JIT and the bytecode format.
- The interpreter's in-loop forward (dz 01a20f11-e9e2).

## Anti-goals

- A function gets a fast path that every path to it has already ruled
  out by an unconditional reify. (Hence condition 6 below.)
- A function with one straight-line forward and no `try` pays a register
  test. (Hence the elision below.)

## Approaches considered

1. **A separate flag** ("the object may have been seen"), false on
   entry, set by slow paths and by other uses, as a stack slot that
   Mem2Reg folds. Rejected: where it does not fold (the second forward,
   loops) it is a second copy of what the lazy register already says,
   and it is less precise (an in-range `arguments[i]` read would set
   it).
2. **Expose the lazy register early**, in the optimizer, with a
   value-returning reify so Mem2Reg folds the test. Rejected:
   `GetArgumentsPropByVal` writes the register back, so the slot stays in
   memory for functions that read `arguments[i]`; it needs a new
   instruction, two reify forms, and edits to the passes keyed on
   `CreateArgumentsInst` (`Inlining.cpp:194-197`, `FuncSigOpts.cpp:34`,
   `CodeMotion.cpp:194`). Producing the lazy form before Mem2Reg and
   inlining would also lose laziness for indirect uses
   (`var a = arguments; a.length`), which become direct only after those
   passes.
3. **Test the lazy register, at lowering** (chosen). The forward
   lowering moves into `LowerArgumentsArray`, where the register is
   created. One piece of state, more precise than the flag, and
   `CallBuiltin applyArguments`, which reads the running function's
   frame, is created after all inlining.

The user picked 3, with the static elision of the test.

## Design

### Where

`LowerArgumentsArray` gets a constructor parameter, `bool optimize`
(HBC: `options.optimizationEnabled`; SH: `optimize`). The forward
lowering happens only when it is true. The fast path now follows the
backend's optimization flag, so pipelines that never ran
`LowerBuiltinCallsOptimized` (`-O4`, custom pass lists) get it too; with
the parent compiler `-O4` emitted none. The `apply` branch of
`tryOptimizeKnownCallable` (`LowerBuiltinCalls.cpp:301-342`) and
`applyID` (`:61, :79, :97`) are removed.

### Forward site

After the property-load rewriting (`Passes.cpp:380-411`), a remaining
user `U` of the `CreateArgumentsInst` is a *forward site* when all of
these hold:

1. `U` is a `CallInst` or an `HBCCallNInst`.
2. Its new.target is `LiteralUndefined`.
3. It has three arguments (`this` and two more).
4. Argument 2 is the `CreateArgumentsInst`, and no other operand of `U`
   is.
5. Its callee is a `BaseLoadPropertyInst` whose property is the literal
   string `apply`.
6. The walk below has not proved the register reified at `U`: some
   path from the function's entry reaches `U` without passing an
   *unconditional reify*. This is conservative. It does not say the
   register can be `undefined` at run time; where it cannot, the
   register test keeps the fast path from running.

Condition 2 is new. Today `new f.apply(x, arguments)` gets a fast path
that cannot run: `CreateThis` on the builtin `apply`, which is not a
constructor, throws before the guard. The condition stops emitting it.

Condition 5 does not require the load's object to be the call's `this`,
as today: calling the builtin `apply` with `this` = T and arguments
(A, `arguments`) is `applyArguments(T, A)` wherever the callee was
loaded from.

An **unconditional reify** is a user of the `CreateArgumentsInst` that
is neither a phi nor a candidate by conditions 1-5: the pass puts a
`LIRReifyArguments` in front of it. Condition 6 is one walk of the block
graph from the entry block. Visiting a block, scan its instructions in
order: a candidate met before any unconditional reify of that block
satisfies condition 6; if the block has an unconditional reify, do not
continue to its successors, otherwise visit them. A candidate the walk
never marks is handled as an ordinary user, with a reify in front.

This covers a join as well as a dominating reify:

```js
if (c) g(arguments); else h(arguments);
return f.apply(this, arguments);     // no fast path: both arms reified
```

The walk knows only the reifies the pass inserts. After
`arguments.callee; return f.apply(this, arguments);` the register is
always reified, by the slow path of `GetArgumentsPropByVal`, but the
forward stays a site: it gets a fast path that the register test never
lets run. In that rare shape it costs code size and one executed
register test; behavior does not change.

A candidate that fails condition 6 becomes an unconditional reify
itself, but the walk need not be repeated: every path to it already
passed one, so it blocks no path that was open.

The walk is sound in a function with a `try`. A handler is entered from
some instruction of the `try` body before or after any reify there, and
the graph has an edge to the handler from the `TryStartInst`, which is a
terminator and so comes after every instruction of its own block. Any
executed path that reaches the handler without a reify therefore has a
graph path that does too.

### Rewrite of a site

With `oldBB` the site's block, `call` the site, `slot` the lazy
register:

```
oldBB:    ...
          %v = LoadStack slot                 ; only if the test is needed
          CondBranch %v, slowBB, checkBB      ; only if the test is needed
checkBB:  BranchIfBuiltin functionPrototypeApply, callee, fastBB, slowBB
fastBB:   %f = CallBuiltin applyArguments(call.getThis(), call.getArgument(1))
          Branch newBB
slowBB:   LIRReifyArguments slot
          %a = UnionNarrowTrusted(LoadStack slot) : object
          call, with argument 2 replaced by %a
          Branch newBB
newBB:    %r = phi(%f from fastBB, call from slowBB)
          the rest of oldBB; every use of call now uses %r
```

Every instruction the rewrite creates takes the source location of
`call`: the builder's location is set from the call before anything is
created, as the pass does for ordinary users (`Passes.cpp:452-453`).
Moving the builder's insertion point does not change its location
(`lib/IR/IRBuilder.cpp:1581-1589`), so without this the new
instructions would carry the location of whichever user was processed
before. The pass's existing handling of phi users is not changed.

Without the test, `oldBB` ends in the `BranchIfBuiltin`. The slot holds
`undefined` or an object, so the branch on its truth value is exact.
`splitBasicBlock` updates the phis of `oldBB`'s successors
(`include/hermes/Optimizer/Scalar/Utils.h:60-68`). The phi is created
even when the call's result is unused, as today; DCE runs after the pass
when optimizing.

Join contract: `fastBB` and `slowBB` each define one value and have
`newBB` as their only successor; `newBB` starts with the phi; the slot
is the only state the two paths treat differently (written on the slow
path, untouched on the fast one).

### When the test is dropped

A *reify point* is an instruction that may write the lazy register:

- every remaining user of the `CreateArgumentsInst` that is not a phi
  (the unconditional reifies, and each site, whose slow path reifies);
- for a phi user, the terminator of each predecessor block whose entry
  is the `CreateArgumentsInst` (the reify goes on that edge);
- every `HBCGetArgumentsPropByValInst` the pass created.

`LIRGetArgumentsLength` is not one.

The test at site `S` in block `B` is dropped when the register is
provably `undefined` at `S`:

- the function contains no `TryStartInst`; and
- no reify point other than `S` precedes `S` in `B`; and
- `B` is not reachable, by one or more edges, from any block that
  contains a reify point (`S`'s own block included, which covers loops).

The `try` rule exists because a call that throws reaches the handler by
an edge the block graph does not have. The handler is a successor of the
`TryStartInst`, of each `TryEndInst` and of each throw instruction
inside the region (`include/hermes/IR/Instrs.h:3796-3834, 3464-3469`),
but not of a block that merely contains a call. In

```js
try { while (true) f.apply(this, arguments); }
catch (e) { g.apply(this, arguments); }
```

the loop block's only successor is itself, so reachability alone would
drop the test in the handler although the loop's slow path reifies and
the target then throws. (The simpler `try { f.apply(...) } catch ...`
does not show this: its body ends in a `TryEndInst`, which has the
edge.) The rule is function-wide for simplicity; the cost is one
conditional branch at each forward of a function that has a `try`.

The analysis runs once per function, before any block is split, on the
set of users as it stands after the property-load rewriting.

### What the generated code looks like

One forward, straight line (unchanged from today):

```
BranchIfBuiltin -> fast: CallBuiltin / slow: Reify, call
```

Box2D's shape: the first forward as above; the second forward has the
register test in front, because the first one's slow path reaches it.

A forward in a loop, or anywhere in a function with a `try`: the test
is kept.

`arguments[0] = 12; f.apply(this, arguments)`: no fast path, as today
(condition 6).

## Why it is correct

Claim: at a site, "register is `undefined`" implies "forwarding the
frame equals forwarding the object".

- The frame's arguments are never written after entry; the lazy scheme
  already depends on this (`ReifyArguments` builds the object from the
  frame whenever it first runs).
- The object does not exist while the register is `undefined`, so no
  code can have changed it.

Claim: dropping the test is sound. If no reify point can execute before
`S` on any path from entry, the register still holds its initial
`undefined` at `S`. The three conditions above are that statement over
the block graph, plus the `try` rule for the edges the graph lacks.

Counterexamples tried against the design:

| Attempt | Outcome |
|---|---|
| Loop, first iteration slow, second fast | `S` reaches itself; test kept; second iteration sees an object |
| Out-of-range `arguments[5]` with a getter on `Object.prototype` that changes `this[0]`, then a forward | `GetArgumentsPropByVal` is a reify point; test kept |
| `var a = c ? arguments : o; a[0] = 42;` then a forward | the phi's predecessor is a reify point; test kept |
| Slow forward in a loop inside `try` throws after the callee changed the object; forward in `catch` | function has a `try`; test kept |
| `if (c) g(arguments); else h(arguments);` then a forward | not a site (condition 6) |
| `f.apply(arguments, arguments)` | not a site (condition 4); reified before the call |
| `new f.apply(this, arguments)` | not a site (condition 2) |
| Generator or async function that forwards | `LowerGeneratorFunction` runs first in both lowering pipelines and moves the `CreateArgumentsInst` to the outer function, storing it in a variable (`lib/Optimizer/Scalar/LowerGeneratorFunction.cpp:364-380`); that store is an unconditional reify at entry, the inner function has no `CreateArgumentsInst` |
| Arrow function using the outer `arguments` | the outer function stores the object for the closure: an unconditional reify; if the optimizer inlines the arrow first, the use is direct and the rules above apply |
| Two slow forwards must pass the same object | both reify the same register; `ReifyArguments` is a no-op the second time |

`DedupReifyArguments` (`Passes.cpp:472-520`) removes a reify that
another reify properly dominates. A slow path's reify can be dominated
by an unconditional reify or by a phi-edge reify (a loop preheader edge
that passes `arguments` into a phi), never by another site's slow path
(the fast path goes around it). Removing it is correct in both cases,
because the dominating reify has already filled the register.

## Tests

Every test names what it fails on; the plan proves each failure by
breaking the code.

### Lowered IR (`-dump-lir`, HBC), one function per case

| Case | Expectation | Fails when |
|---|---|---|
| one forward, straight line, no `try` | diamond, no `LoadStack`/`CondBranch` test | the elision is removed |
| two forwards in sequence | first without the test, second with it | before the feature (no fast path at all); the test is never emitted |
| forward in a loop | test present | reachability ignores the site's own block |
| forward after `arguments.length` | no test | `.length` is treated as a reify point |
| forward after `arguments[i]` | test present | `GetArgumentsPropByVal` is not a reify point |
| forward after a phi of `arguments` | test present | phi edges are not reify points |
| one forward, then an unrelated `try` | test present | the `try` rule is removed |
| `try { while (true) forward } catch { forward }` | test present in the handler | the `try` rule is removed (the plain `try { forward } catch { forward }` is masked by the `TryEndInst` edge and is not the test for this) |
| `arguments[0] = 12;` then forward | no `CallBuiltin` | condition 6 is removed |
| `if (c) g(arguments); else h(arguments);` then forward | no `CallBuiltin` | condition 6 is weakened to dominance |
| `if (c) g(arguments);` then forward | test present, `CallBuiltin` present | condition 6 demotes a site that one arm leaves unreified |
| `new f.apply(this, arguments)` | no `CallBuiltin` | condition 2 is removed |
| `f.apply(arguments, arguments)` | no `CallBuiltin` | condition 4 is removed |
| any forward at `-O0` | no `CallBuiltin` | the `optimize` flag is ignored |

The two existing tests, `test/Optimizer/apply-arguments-fastpath.js` and
`-bail.js`, check `-dump-ir`, where the fast path no longer appears.
They move to the lowered-IR form and keep their cases.

All lowered-IR tests run with IR verification on.

### Run time: values

One file, expected output identical at `-O0` and `-O`, run in the
interpreter and under the JIT. Each case forwards to a target that
prints what it received, so forwarding the frame where the object was
due prints different values:

- the loop reproduction from "Problem" (fails today at `-O`);
- two forwards where the first target's own `apply` changes an element
  and the length of the object;
- two slow forwards receive the same object (identity kept by the first
  and compared by the second);
- a getter on `Object.prototype` for an out-of-range index that changes
  `this[0]`, read through `arguments[5]`, then a forward (fails when
  `GetArgumentsPropByVal` is not a reify point);
- `var a = c ? arguments : o; a[0] = 42;` then a forward, called with
  `c` true and with `c` false (fails when phi edges are not reify
  points);
- the `try { while (true) ... } catch` case, where the first target's
  own `apply` changes the object and throws (fails when the `try` rule
  is removed);
- results: a forward whose result is returned, with the fast and the
  slow path returning different values; two forwards whose results are
  added; a forward in one arm of an `if` whose result meets another
  value in a phi while `arguments` meets another value in a second phi
  (fails when the result phi or the block split is wrong);
- a generator and an async function that forward;
- source location: a target that throws, forwarded from a function that
  uses `arguments` on other lines first; the stack trace must name the
  line of the forward (fails when the rewrite does not set the
  location).

The same file is also compiled and run by the SH backend if the suite
can execute SH output (`test/shermes` uses `%shermes -exec`); the plan
confirms the harness.

### Run time: the fast path is taken

The values above cannot tell a fast forward from a needless slow one.
`JitCounter::NumForwardedCalls` can: the JIT's forward helper counts
each forward it performs (`lib/VM/JIT/JitHandlers.cpp:1307`), and
`test/jit/forward-arguments.js` already checks exact counts under
`-Xjit-emit-counters`. A JIT test with exact counts for:

| Case | Count | Fails when |
|---|---|---|
| two forwards in sequence, both builtin `apply`, N calls | 2N | the second site reifies or tests wrongly |
| a forward in a loop of K iterations, builtin `apply` | K | a tested site takes the slow path |
| in-range `arguments[0]` read, then a forward, N calls | N | the read is treated as having reified |
| out-of-range read that hits an accessor, then a forward | 0 | the register test is missing (also caught by values) |
| forward after `if (c) g(arguments)`, `c` false, N calls | N | condition 6 demotes the site |

## Measurements

x86-64 Release, JIT and interpreter, HV64 and HV32, from bytecode made by
each build's own `hermesc -O`, medians of 9, rotated, against the
parent commit:

- Box2D improves by more than its run-to-run spread under the JIT.
- Every other Octane and React benchmark stays within its spread.
- RayTrace's `Class.create` wrapper has the same bytecode instructions
  as with the parent compiler.
- Report the total bytecode size change over the benchmark set.

## Left to the builder

- Whether the site analysis is a helper function or inline in
  `runOnFunction`, and the data structure for reachability.
- Whether the register test branches on the loaded value or compares it
  with `undefined`; pick the one with the smaller bytecode and say
  which.
- The names and directories of the new tests.
- Updating comments and docs that describe the one-user rule, and
  closing dz 01a20f11-e9f4 in the feature commit.
