# Forward Arguments via the Lazy Register Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every `f.apply(x, arguments)` gets the fast path
(`CallBuiltin HermesBuiltin.applyArguments`) whenever the `arguments`
object has not been created yet, however many times the function
forwards, and the loop miscompile of the one-user rule is fixed.

**Architecture:** The forward lowering moves from
`LowerBuiltinCallsOptimized` (optimizer, before Mem2Reg) into
`LowerArgumentsArray` (lowering, both backends), where the lazy
arguments register is created. A site takes the fast path when that
register is `undefined` and `f.apply` is the builtin. Two walks of the
block graph decide, per site, whether it is a site at all and whether
the register test can be dropped.

**Tech Stack:** C++17 (Hermes IR, HBC and SH lowering), lit/FileCheck,
`utils/lit-expect-gen`, arm64 under qemu-user for the JIT suite.

**Spec:** doc/superpowers/specs/2026-11-28-forward-arguments-lazy-register-design.md
(read it first; "the spec" below). Issue: dz 01a20f11-e9f4.

## Global Constraints

- Scope and non-goals are the spec's: compiler only. No change to the
  VM, the JIT, the interpreter, the bytecode format, the `f.call(...)`
  fast path, `-O0` output, or where `LowerArgumentsArray` lives.
- The pass's constructor becomes
  `explicit LowerArgumentsArray(bool optimize)`; the fast path is
  emitted only when `optimize` is true (HBC:
  `options.optimizationEnabled`; SH: `optimize`).
- A forward site is defined by the spec's conditions 1-6, the rewrite by
  "Rewrite of a site", the dropped test by "When the test is dropped".
  Do not add or relax a condition; a condition that looks unnecessary is
  a finding to report.
- 80 columns, 2-space indent, a doc comment on every declaration.
  Before each commit, format only the changed lines. `git clang-format`
  refuses files with unstaged changes, so:
  `git add <files> && git clang-format HEAD -- <files> && git add <files>`.
- Never `cd`; use absolute paths, `git -C`, or `( cd dir; cmd; )`. The
  working directory is the repo root, `/home/tmikov/work/hermes-x86-jit`;
  paths are relative to it.
- Never push or fetch. Never `git stash`, `git reset --hard` or
  `git clean`. Never `git add -A`, `git add .`, `git add -N .` or
  `git add dz/issues`: stage exact paths. Never touch the untracked
  `2026-09-08-putbyval-typed-array-measurements.md`, `HANDOFF.md`,
  `doc/superpowers/plans/2026-11-18-computed-put-cost-cuts.md` and
  `dz/issues/01a063df-0527-71dc-89c2-2464bff4a1e4.md`.
- Build trees (configured, in the repo root):
  - x86-64, ASan Debug, Hades, JIT forced: `cmake-build-x86jit` (HV64,
    the reference tree), `cmake-build-x86jit-hv32`,
    `cmake-build-x86jit-boxed`;
  - x86-64, ASan Debug: `cmake-build-x86jit-malloc` (MallocGC),
    `cmake-build-x86jit-hsan` (Handle-SAN);
  - arm64, Debug, run under qemu-user: `cmake-build-arm64`,
    `cmake-build-arm64-hv32`, `cmake-build-arm64-boxed`;
  - Release, x86-64: `cmake-build-jit2` (HV64), `cmake-build-jit2-hv32`;
  - `cmake-build-host`: host compilers for the arm64 trees. This change
    is in the compiler, so before building any arm64 tree:
    `cmake --build cmake-build-host --target hermesc shermes`.
- Build a tree for the lit tests with
  `cmake --build <tree> --target hermes hermesc shermes-dep`. The
  internal bytecode is compiled by the tree's own compiler during the
  build, with IR verification; a verifier error there is a compiler
  bug, not a build problem.
- Lit for a subset, without relinking the unit tests:
  ```bash
  # runlit <tree> <regex>: the lit tests whose path matches <regex>.
  runlit() {
    ( export LIT_FILTER="$2"
      eval "$(ninja -C "$1" -t commands check-hermes | tail -1)" )
  }
  runlit cmake-build-x86jit 'apply-arguments-f|forward-arguments'
  ```
  That filter selects the 15 tests of this work: the 4 lowered-IR tests
  (3 under `test/BCGen/HBC`, 1 under `test/BCGen/SH`), the 3 under
  `test/hermes` (2 new, plus the existing
  `apply-arguments-fastpath-bail.js`), and the 8 under `test/jit` (2
  new). The whole suite: `cmake --build <tree> --target check-hermes`.
  On the parent commit the reference tree reports 4840 passes, 6
  expected failures, 163 unsupported.
- Regenerate the expectations of one auto-generated test (the part
  below its "Auto-generated content below" line) with
  ```bash
  cmake-build-x86jit/bin/hermesc -O -target=HBC -verify-ir -dump-lir <test> |
    python3 utils/lit-expect-gen/generate.py --match-full-lines <test>
  ```
  (for the test under `test/BCGen/SH`:
  `cmake-build-x86jit/bin/shermes -O -verify-ir -dump-lir <test> | ...`), with
  binaries built from the code being tested, and read the result before
  trusting it.
- Prove-can-fail: every test is shown to FAIL with the mutation the plan
  names for it; then the code is restored, rebuilt and the test re-run
  green. A mutation that does not fail is a defect of the test:
  strengthen the test.
- Long jobs (the mutation matrix, `check-hermes`, the arm64 suites, the
  benchmarks) are run by the controller in the background, not by a
  subagent: a subagent cannot wait for them. A subagent prepares the
  script, proves it on one case, and hands back.
- Measurements only from precompiled bytecode, each build's own
  `hermesc -O -emit-binary`, pinned to one core, rotated order, medians.
- `S=/tmp/claude-1000/perf-nov23/multi`; every temporary file goes
  there, never in the repo. From the planning it holds: `$S/tests/` (the
  eight test files, the four lowered-IR ones with expectations
  generated by the trial; `jit-apply-arguments-forward.js` there is
  `test/jit/apply-arguments-forward.js` and
  `sh-apply-arguments-fastpath.js` is
  `test/BCGen/SH/apply-arguments-fastpath.js`), `$S/plan/reference.patch` (the trial of Task 1's code
  against the parent commit, also in the appendix),
  `$S/mut/dryrun.py` (the mutation driver used in the planning) and
  `$S/bench6.py` (the benchmark driver, pinned to core 6).
- Commits: one per task; fix rounds are folded into the task's commit
  (`git commit --amend`). Messages follow the `tightening-commit-messages`
  skill: subject at most 72 columns, body wrapped at 72, ``` fences for
  code, last line
  `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Facts measured in the planning

A trial of Task 1 (the appendix's reference implementation) was built in
`cmake-build-x86jit` on the parent commit 83f7c2034 and then removed.

- **The new tests on the parent compiler.** With the eight test files
  in place and the unchanged compiler, 5 of the 15 fail and 10 pass:
  - `BCGen/HBC/apply-arguments-fastpath-sites.js` and
    `BCGen/SH/apply-arguments-fastpath.js`: `two` has no fast path at
    all;
  - `hermes/apply-arguments-forward.js`: the `-O` run prints
    `show self 1 obj` where `show self 1 42` is due (the loop bug);
    `jit/apply-arguments-forward.js`, the same file under the JIT, fails
    the same way;
  - `jit/forward-arguments-sites.js`: the CNT run prints
    `NumForwardedCalls: 12`, not 37 (only `loop` has one user).

  `BCGen/HBC/apply-arguments-fastpath.js` and `-bail.js`, in their new
  lowered-IR form, pass on the parent compiler: for one straight-line
  forward the lowered IR does not change.
- **With the trial:** all 15 pass, and the whole suite
  (`check-hermes`, reference tree) fails only
  `Optimizer/apply-arguments-fastpath.js`, the test that this plan moves.
- **Mutations:** each of M01 to M25 below failed the tests named for it
  (`$S/mut/results-cmake-build-x86jit.txt`).
- **Bytecode:** `-dump-bytecode` of `benchmarks/octane/raytrace.js`
  differs from the parent's in one line, a new entry of the debug source
  table (`bc 36: line 426 col 28`): the fast path now carries the call's
  source position. The instructions are identical. Box2D goes from 82 to
  188 `applyArguments` sites; `box2d.hbc` from 323845 to 326529 bytes.
- **Speed, trial bytecode against the parent's, same VM binary**
  (Release HV64, medians of 9, core 6): Box2D x1.116 under the JIT
  (spreads 4.6% / 2.8%) and x1.036 in the interpreter; RayTrace x1.005
  and x1.009.
- **SH:** `shermes -O -exec` of the values test prints the same as the
  bytecode interpreter.

## Review Focus

Input classes the spec implies and no lowered-IR case pins; each has a
case in `test/hermes/apply-arguments-forward.js` (Task 1 owns the code):

1. A forward written in an arrow function, which the optimizer inlines
   into the function whose `arguments` it uses: it must forward that
   function's arguments (`closures`: `viaArrow`).
2. An arrow function that changes the outer `arguments` before the
   forward: the forward must pass the changed object (`closures`:
   `arrowChanges`).
3. A forward in a `finally` block after a slow forward in the `try`
   block, on the normal and on the throwing way in (`control`:
   `inFinally`).
4. A forward reached both with and without a store into `arguments`, by
   `switch` fall-through (`control`: `inSwitch`).
5. A strict function's slow forward must create the strict kind of
   arguments object (`strict`).

---

### Task 1: The tests, the forward lowering in `LowerArgumentsArray`, the old lowering removed

**Files:**
- Create: `test/BCGen/HBC/apply-arguments-fastpath-sites.js`,
  `test/BCGen/SH/apply-arguments-fastpath.js`,
  `test/hermes/apply-arguments-forward.js`,
  `test/hermes/apply-arguments-forward-location.js`,
  `test/jit/apply-arguments-forward.js`,
  `test/jit/forward-arguments-sites.js`
- Move: `test/Optimizer/apply-arguments-fastpath.js` and
  `test/Optimizer/apply-arguments-fastpath-bail.js` to `test/BCGen/HBC/`
  (`git mv`), then change their RUN line and regenerate
- Modify: `include/hermes/BCGen/HBC/Passes.h` (class
  `LowerArgumentsArray`), `lib/BCGen/HBC/Passes.cpp`
  (`LowerArgumentsArray::runOnFunction` and two new functions),
  `lib/BCGen/HBC/LoweringPipelines.cpp:69`, `lib/BCGen/SH/SH.cpp:2764`,
  `lib/Optimizer/Scalar/LowerBuiltinCalls.cpp` (the `apply` branch at
  301-342 and `applyID` at 60-61, 79, 97 removed)

**Interfaces:**
- Consumes: nothing from another task.
- Produces: the pass with the constructor
  `explicit LowerArgumentsArray(bool optimize)`, and the eight test
  files that Task 2 mutates against.

- [ ] **Step 1: Put the tests in place**

`git mv` the two existing tests to `test/BCGen/HBC/`. In both, the RUN
line becomes

```
// RUN: %hermesc -O -target=HBC -verify-ir -dump-lir %s | %FileCheckOrRegen --match-full-lines %s
```

and nothing else above the "Auto-generated content below" line changes.
Create the six new files from the appendix ("Appendix: test files"),
verbatim. `$S/tests/` has all eight as files; for the four lowered-IR
tests those copies include the expectations the trial generated, which
Step 4 must reproduce.

- [ ] **Step 2: Run them on the unchanged compiler**

```bash
cmake --build cmake-build-x86jit --target hermes hermesc shermes-dep
runlit cmake-build-x86jit 'apply-arguments-f|forward-arguments'
```

Expected: 10 pass and exactly the 5 named in "Facts measured in the
planning" fail, each for the reason given there. (To run the lowered-IR
tests at this point use the expectations from `$S/tests/`.) Anything
else is a finding: stop and report.

- [ ] **Step 3: Implement**

`include/hermes/BCGen/HBC/Passes.h`, in `LowerArgumentsArray`:

```cpp
  /// Whether to give f.apply(x, arguments) a fast path.
  bool optimize_;

  /// Find the users of \p createArguments that get the fast path. ...
  /// \param[out] sites maps each such call to whether it has to test the
  ///   lazy register.
  void findForwardSites(
      Function *F,
      CreateArgumentsInst *createArguments,
      AllocStackInst *lazyReg,
      llvh::SmallDenseMap<Instruction *, bool, 4> &sites);

  /// Replace \p call with the fast path, the original call behind a
  /// reify of \p lazyReg, and a phi of the two results.
  void lowerForwardSite(
      IRBuilder &builder,
      BaseCallInst *call,
      AllocStackInst *lazyReg,
      bool isStrict,
      bool needsTest);

 public:
  explicit LowerArgumentsArray(bool optimize);
```

`lib/BCGen/HBC/Passes.cpp`: a file-local
`static bool isForwardCandidate(Instruction *user, CreateArgumentsInst *createArguments)`
for the spec's conditions 1-5; `findForwardSites` for condition 6 and
for the dropped test; `lowerForwardSite` for the rewrite. In
`runOnFunction`, `findForwardSites` is called once, after the
property-load loop and before the loop over the remaining users, and
only when `optimize_`; in that second loop a user that is in `sites`
goes to `lowerForwardSite` and is otherwise handled as today.

The appendix ("Appendix: reference implementation") is the trial's
code, which passes every test and mutation of this plan; follow it
unless you find it wrong, and say so if you do. The points a reader
would not get from the spec alone:

- `BaseCallInst` hides `getOperand`; count the uses of
  `createArguments` through the `Instruction *`, and replace argument 2
  with `call->setArgument(array, 2)`.
- `splitBasicBlock` (`hermes/Optimizer/Scalar/Utils.h`) moves the call
  and everything after it to the new block and fixes the successors'
  phis; the caller adds the terminator of the old block.
- The phi's type is the call's (`phi->setType(call->getType())`); no
  type inference runs after this pass in HBC.
- `builder.setLocation(call->getLocation())` comes first in
  `lowerForwardSite`.
- The analysis reads `createArguments->getUsers()` and
  `lazyReg->getUsers()` as they stand after the property-load loop:
  `HBCGetArgumentsPropByValInst` uses the register, not
  `createArguments`.

Then the two pipeline lines (`new LowerArgumentsArray(options.optimizationEnabled)`,
`new hbc::LowerArgumentsArray(optimize)`), and in
`LowerBuiltinCalls.cpp` delete the `apply` branch of
`tryOptimizeKnownCallable`, the `applyID` member, its initializer and
its insertion into `calleeNamesToTryOptimize_`. The `call` branch
stays.

- [ ] **Step 4: Rebuild, regenerate the four lowered-IR tests and read them**

The expectations come from the compiler under test, so build first:

```bash
cmake --build cmake-build-x86jit --target hermes hermesc shermes-dep
```

Regenerate with the commands in "Global Constraints". Then check, by
reading the generated text, per function:

| Function | `CallBuiltinInst` | register test (`CondBranchInst` on a `LoadStackInst` of `$arguments`) |
|---|---|---|
| `foo` (`apply-arguments-fastpath.js`) | 1 | 0 |
| `foo` (`-bail.js`) | 0 | 0 |
| `two` | 2 | 1, at the second call |
| `loop` | 1 | 1 |
| `afterLength` | 1 | 0 |
| `afterIndex` | 1 | 1 |
| `afterPhi` | 1 | 1 |
| `thenTry` | 1 | 1 |
| `tryLoop` | 2 | 2 |
| `bothArms` | 0 | 0 |
| `oneArm` | 1 | 1 |
| `ctor`, `asThis`, `asReceiver`, `callOnArguments`, `notApply`, `extra` | 0 | 0 |
| `far` | 1 | 1 |
| `loopFar` | 1 | 1 |
| `viaCall` | 1, in the fast arm of the `functionPrototypeCall` guard, with operands `target` and `this` | 0 |
| `two` (`test/BCGen/SH`) | 2, the slow calls being `CallInst` | 1, at the second call |
| `stored` (`test/BCGen/SH`) | 0 | 0 |

and `diff` each against its copy in `$S/tests/`: no difference is
expected. A difference in register or block numbers only is acceptable
if the table holds; say so in the report.

- [ ] **Step 5: Run the 15 tests and the whole suite**

```bash
runlit cmake-build-x86jit 'apply-arguments-f|forward-arguments'
```

Expected: 15 pass. Then hand back for the controller to run
`cmake --build cmake-build-x86jit --target check-hermes` (expected:
4846 passes, 6 expected failures, 163 unsupported, nothing unexpected;
4840 plus the six new tests).

- [ ] **Step 6: Commit**

The thirteen files, staged by path. Subject:
`Compiler: forward arguments at every f.apply(x, arguments)`.

---

### Task 2: Every mutation, then the suites on every tree

**Files:**
- Modify: a test file, only if a mutation does not fail and the test
  has to be strengthened
- Scratch: `$S/mut/` (patches, logs, the result table)

**Interfaces:**
- Consumes: the committed code and tests of Task 1.
- Produces: `$S/mut/results.txt`, one line per mutation, and the suite
  results; no source change is left behind.

The mutations. Each is a minimal edit of the code as committed; "fails"
is what the planning's dry run observed with the reference
implementation, and at least those files must fail. `sites` is
`BCGen/HBC/apply-arguments-fastpath-sites.js`, `values` is
`hermes/apply-arguments-forward.js`, `count` is
`jit/forward-arguments-sites.js`, `sh` is
`BCGen/SH/apply-arguments-fastpath.js`. The dry run of M01 to M19
predates `jit/apply-arguments-forward.js`, which runs the `values`
file under the JIT and is expected to fail wherever `values` does, and
`sh`, which by its two cases should also fail for M01, M02, M06, M07,
M08, M13 and M14 (a prediction, not a measurement; Step 3 records what
it does).

| # | Edit | Fails |
|---|---|---|
| M01 | the register test is never emitted | `sites`, `values`, `count` |
| M02 | the register test is always emitted | `sites`, `BCGen/HBC/apply-arguments-fastpath.js` |
| M03 | the rule for functions with a `try` removed | `sites` (`thenTry`, `tryLoop`), `values` (`try`) |
| M04 | `HBCGetArgumentsPropByValInst` is not a reify point | `sites`, `values` (`getter`), `count` |
| M05 | a phi's predecessor is not a reify point | `sites`, `values` (`phi`) |
| M06 | a reify point earlier in the site's block is ignored | `sites`, `values`, `count` |
| M07 | candidates are not reify points (only the other users are) | `sites`, `values` (`loop`, `two`) |
| M08 | condition 6 removed: the walk never stops at an unconditional reify | `sites` (`bothArms`), `BCGen/HBC/apply-arguments-fastpath-bail.js` |
| M09 | condition 6 too strict: the walk does not leave the entry block | `sites` (first in `loop`; FileCheck stops there, so `oneArm` is not reached), `count` (its `arm` case), `jit/forward-arguments-catch.js` |
| M10 | the new.target check removed | `sites` (`ctor`) |
| M11 | the single-use check removed | `sites`, `values` and its JIT run (the compiler asserts: every user of the arguments object must have been rewritten) |
| M12 | `optimize_` ignored | `sites` (the O0 run), `jit/forward-arguments-construct.js` (its lazy run) |
| M13 | the fast call's two operands swapped | every test with a fast forward (11 of the planning's 13) |
| M14 | the slow path's strictness flipped | `sites`, `BCGen/HBC/apply-arguments-fastpath.js`, `values` (`strict`) |
| M15 | `builder.setLocation(...)` removed | `hermes/apply-arguments-forward-location.js` |
| M16 | the phi's two entries swapped | the build: the IR verifier fails after `LowerArgumentsArray` while compiling the internal bytecode |
| M17 | the property name is not checked | `sites` (`notApply`) |
| M18 | `getNumArguments() < 3` in place of `!= 3` | `sites` (`extra`) |
| M19 | `LowerBuiltinCalls.cpp` as on the parent commit (the old lowering kept) | `sites`, `BCGen/HBC/apply-arguments-fastpath.js`, `values` (`loop`) |
| M20 | `call->getArgument(2) != createArguments` removed from the candidate check | `sites`, `values` and its JIT run (the compiler asserts: every user of the arguments object must have been rewritten) |
| M21 | the transitive part of the reachability removed (direct successors of reify blocks only) | `sites` (`far`, `loopFar`), `values` (`arms`: `far`, `loopFar`) |
| M22 | the SH pipeline passes `false` to the pass | `sh` |
| M23 | only `HBCCallNInst` is accepted as a candidate | `sh` |
| M24 | the fast call's function is the object `apply` was loaded from, not the call's `this` | `sites` (`viaCall`), `values` (`shapes`), `count` |
| M25 | the count of uses of the arguments object starts after the call's `this` | `sites`, `values` and its JIT run (the compiler asserts: every user of the arguments object must have been rewritten) |

The matrix runs on `cmake-build-x86jit` only. The mutated code is one
compiler pass, compiled the same for every heap mode and CPU; the other
trees get the final suites below. M10, M17 and M18 are visible only in
the lowered IR: with them the generated code is larger but behaves the
same (the spec explains M10; `f.bind(x, arguments)` fails the builtin
guard at run time; the builtin `apply` ignores a third argument).

- [ ] **Step 1: Write the twenty-five patches**

For each mutation: make the edit, `git diff > $S/mut/M<nn>.patch`,
`git checkout -- <the edited file>`; check each with
`git apply --check`. `$S/mut/dryrun.py` has the planning's edits as
text replacements against the reference implementation and may be
adapted.

- [ ] **Step 2: Write the driver and prove it on M01**

A script `$S/mut/run.py` that, for each patch: applies it, builds
(`hermes hermesc shermes-dep`), runs the 15 tests, appends to
`$S/mut/results.txt` the mutation, the failed tests and for each the
first line of its failure, or `BUILD-FAILED` with the first error line;
then reverses the patch and checks `git diff --quiet -- lib include`.
Run it for M01 alone and show the line. Then hand back: the controller
runs all twenty-five (about 40 minutes) and resumes this task with the
result file.

- [ ] **Step 3: Check the results against the table**

Every line must name at least the table's files; M16 must be
`BUILD-FAILED` with the verifier's message. For a mutation that did not
fail, or failed elsewhere only: find out why (read the output),
strengthen the test, re-verify it on the committed code and at `-O0`,
and re-run that mutation. If the table is wrong, say so with the
output; do not edit the table to fit.

- [ ] **Step 4: The suites (run by the controller)**

`git diff --quiet -- lib include` must hold. Then:

```bash
cmake --build cmake-build-host --target hermesc shermes
for t in cmake-build-x86jit cmake-build-x86jit-hv32 \
    cmake-build-x86jit-boxed; do
  cmake --build $t --target check-hermes
done
for t in cmake-build-arm64 cmake-build-arm64-hv32 cmake-build-arm64-boxed; do
  cmake --build $t --target hermes hermesc
  runlit $t 'jit/'
done
for t in cmake-build-x86jit-malloc cmake-build-x86jit-hsan; do
  cmake --build $t --target hermes hermesc shermes-dep
  runlit $t 'apply-arguments-f|forward-arguments'
done
```

Expected: no unexpected failure anywhere; the arm64 JIT suites report
185 passes (183 plus the two new tests under `test/jit`).

- [ ] **Step 5: Commit, if a test changed**

Only the strengthened test files, staged by path; the message says
which mutation each change makes fail. If nothing changed there is no
commit; the report is the deliverable.

---

### Task 3: Benchmarks, the issues

**Files:**
- Modify: `dz/issues/01a20f11-e9f4-7198-9466-e24efcee8070.md` (by
  `dz close`), `dz/issues/01a20bbb-3dec-76c8-bd4e-c18eecc4f395.md` (by
  `dz comment`)
- Create: one file under `dz/issues/` (by `dz add`)
- Scratch: `$S/vm-64`, `$S/vm-32`, `$S/bcn64/`, `$S/bcn32/`,
  `$S/bench-*.txt`

**Interfaces:**
- Consumes: the committed code. From earlier work:
  `/tmp/claude-1000/perf-nov23/fwd/bcn64/` and `fwd/bcn32/`, the 22
  benchmarks compiled by the parent's compiler (the commit before this
  work did not change the compiler), and `$S/bench6.py`.
- Produces: the result tables and the issue changes.

- [ ] **Step 1: Build Release and compile the bytecode (controller)**

```bash
cmake --build cmake-build-jit2 --target hermes hermesc
cmake --build cmake-build-jit2-hv32 --target hermes hermesc
cp cmake-build-jit2/bin/hermes $S/vm-64
cp cmake-build-jit2-hv32/bin/hermes $S/vm-32
mkdir -p $S/bcn64 $S/bcn32
for f in /tmp/claude-1000/perf-nov23/fwd/bcn64/*.hbc; do
  b=$(basename $f .hbc)
  for d in /tmp/claude-1000/perf-nov23/src benchmarks/octane \
      /home/tmikov/work/react-benchmarks; do
    [ -f $d/$b.js ] && src=$d/$b.js && break
  done
  cmake-build-jit2/bin/hermesc -O -emit-binary -out $S/bcn64/$b.hbc $src
  cmake-build-jit2-hv32/bin/hermesc -O -emit-binary -out $S/bcn32/$b.hbc $src
done
```

The VM did not change, so one VM binary per heap mode runs both
bytecode sets. Record the total size of the 22 files before and after.

- [ ] **Step 2: Measure (controller)**

The user's other session measures on core 2, so this work uses core 6
(`$S/bench6.py`, otherwise `bench.py` unchanged; bytecode directories
are relative to `/tmp/claude-1000/perf-nov23`). Check `uptime` and
`ps` first; a build in progress invalidates the run.

```bash
ALL=$(ls $S/bcn64 | sed 's/\.hbc$//' | paste -sd,)
python3 $S/bench6.py -r 9 -b $ALL \
  parent=$S/vm-64:fwd/bcn64 new=$S/vm-64:multi/bcn64 | tee $S/bench-jit-64.txt
python3 $S/bench6.py -r 9 -b $ALL \
  parent=$S/vm-32:fwd/bcn32 new=$S/vm-32:multi/bcn32 | tee $S/bench-jit-32.txt
python3 $S/bench6.py -r 9 -b $ALL -f=-Xjit=off \
  parent=$S/vm-64:fwd/bcn64 new=$S/vm-64:multi/bcn64 | tee $S/bench-int-64.txt
python3 $S/bench6.py -r 9 -b $ALL -f=-Xjit=off \
  parent=$S/vm-32:fwd/bcn32 new=$S/vm-32:multi/bcn32 | tee $S/bench-int-32.txt
```

- [ ] **Step 3: Check the spec's criteria**

- `box2d`, JIT, both heap modes: `100 * (ratio - 1)` larger than the
  larger of its two spreads. The planning measured x1.116 with spreads
  of 4.6% and 2.8%.
- Every other benchmark, all four tables: `100 * |ratio - 1|` no larger
  than the larger of its two spreads. One that is outside gets a second
  run of that benchmark alone with `-r 15`; report both.
- `raytrace`: `hermesc -O -dump-bytecode benchmarks/octane/raytrace.js`
  from the new compiler differs from `$S/raytrace.parent.txt` only in
  the debug source table (one more entry).
- Report the interpreter's `box2d` ratios and the total bytecode size
  change; they have no bar.

If `box2d` misses its bar, or another benchmark is outside its spread
in both runs: stop and report the tables. Do not tune the pass.

- [ ] **Step 4: The issues**

- `dz close 01a20f11-e9f4 --as fixed -m -` with a comment that says
  what was done (the lowering moved to `LowerArgumentsArray` and tests
  the lazy register), that it also fixed a miscompile of a forward in a
  loop, and the Box2D numbers.
- `dz comment 01a20bbb-3dec -m -`: the Box2D result, one paragraph.
- `dz add --type task --component compiler "<title>" -m -` for the two
  limits the spec records: every forward in a function with a `try`
  keeps its register test (the rule is function-wide), and a forward
  after `arguments.callee` or another read that always reifies keeps a
  fast path that cannot run. Title:
  `LowerArgumentsArray: sharper analysis for forward sites`.

- [ ] **Step 5: Commit**

The three issue files, staged by exact path. Subject:
`dz: close the forward-twice issue, record the limits of its analysis`.
The spec asks for the closure in the feature commit: the process
squashes this branch's commits into that one commit at the end, so the
closure lands there. It is made here, after the measurements, so that
the closing comment can carry them.

---

## Spec resolutions

Choices the spec leaves to the builder, as made here:

1. The site analysis is three file-local functions
   (`findForwardSites`, `lowerForwardSite`, `isForwardCandidate`);
   reachability uses `llvh::SmallPtrSet` and a worklist.
2. The register test branches on the loaded value
   (`CondBranchInst` on the `LoadStackInst`; bytecode `JmpTrue`), with
   the slow path as the true target. It needs no `undefined` constant
   and is one instruction. The branch on the loaded value also does not
   depend on what type the JIT has recorded for the register, which a
   comparison with `undefined` would (`getArgumentsPropByValImpl` does
   not widen it after its slow path).
3. The lowered-IR tests live in `test/BCGen/HBC/`: the two existing
   ones are moved there and a third holds the new cases. They are
   auto-generated, as the two were.
4. The values test and the source-position test are under `test/hermes`
   so that builds without the JIT run them; `test/jit` has the count
   test and a one-line test that runs the values file under the JIT, as
   `test/jit/computed-key-own-property.js` does for its file. The source-position test is HBC only (the SH backend's
   traces have no positions to compare).
5. Lowered-IR cases beyond the spec's table: `notApply` and `extra` pin
   conditions 5 and 3, whose removal no run-time test can see;
   `asReceiver` pins the position half of condition 4; `far` and
   `loopFar` need the reachability to be transitive; `viaCall` has an
   `apply` loaded from one object and called on another, and
   `callOnArguments` the same with the arguments object as that other
   object. A lowered-IR
   test under `test/BCGen/SH` pins the fast path in the native backend,
   which the values run through `shermes` cannot see.
6. Mutations run on the reference tree only (Task 2 says why).
7. The benchmarks use core 6, not core 2 (Task 3 says why).

## Appendix: test files

The four lowered-IR tests are given without their generated
expectations.

### `test/BCGen/HBC/apply-arguments-fastpath-sites.js`

```js
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// RUN: %hermesc -O -target=HBC -verify-ir -dump-lir %s | %FileCheckOrRegen --match-full-lines %s
// RUN: %hermesc -O0 -target=HBC -verify-ir -dump-lir %s | %FileCheck --check-prefix=O0 %s

// Where f.apply(x, arguments) gets its fast path (BranchIfBuiltinInst and
// CallBuiltinInst applyArguments), and where that fast path is preceded by a
// test of the lazy arguments register (LoadStackInst of $arguments feeding a
// CondBranchInst). One function per case; the comment says what to look for.

// There is no fast path without optimization.
// O0: function two(
// O0-NOT: HermesBuiltin.applyArguments

// Fast path at both calls. The first has no test; the second has one,
// because the first call's slow path creates the object.
function two(f, g) {
  f.apply(this, arguments);
  return g.apply(this, arguments);
}

// Fast path with a test: the call's own slow path reaches it again.
function loop(fs) {
  for (var i = 0; i < fs.length; ++i) fs[i].apply(this, arguments);
}

// Fast path, no test: reading the length never creates the object.
function afterLength(f) {
  if (arguments.length > 1) return f.apply(this, arguments);
  return -1;
}

// Fast path with a test: reading an element can create the object.
function afterIndex(f) {
  var x = arguments[1];
  return f.apply(this, arguments) + x;
}

// Fast path with a test: the object is created on the edge into the phi.
function afterPhi(f, c, o) {
  var a = c ? arguments : o;
  a[0] = 42;
  return f.apply(this, arguments);
}

// Fast path with a test: every test is kept in a function that has a try.
function thenTry(f, g) {
  var r = f.apply(this, arguments);
  try {
    g();
  } catch (e) {
    r += 100;
  }
  return r;
}

// Fast path with a test at both calls. The loop block has no edge to the
// handler, so only the rule for functions with a try keeps the second test.
function tryLoop(f, g) {
  try {
    while (true) f.apply(this, arguments);
  } catch (e) {
    return g.apply(this, arguments);
  }
}

// No fast path: the object is created on both ways to the call.
function bothArms(f, g, h, c) {
  if (c) g(arguments);
  else h(arguments);
  return f.apply(this, arguments);
}

// Fast path with a test: one way to the call leaves the object uncreated.
function oneArm(f, g, c) {
  if (c) g(arguments);
  return f.apply(this, arguments);
}

// No fast path: a construct call.
function ctor(f) {
  return new f.apply(this, arguments);
}

// No fast path: the object is also the receiver.
function asThis(f) {
  return f.apply(arguments, arguments);
}

// No fast path: the method is not apply.
function notApply(f) {
  return f.bind(this, arguments);
}

// No fast path: not the two-argument form.
function extra(f) {
  return f.apply(this, arguments, 1);
}

// No fast path: the object is the receiver, not the argument list.
function asReceiver(f) {
  return f.apply(arguments, []);
}

// Fast path with a test: the block that creates the object is two edges
// away from the call.
function far(f, g, c, d) {
  if (c) g(arguments);
  if (d) g([]);
  return f.apply(this, arguments);
}

// Fast path with a test: the way from the call back to itself goes through
// other blocks.
function loopFar(fs, c) {
  for (var i = 0; i < fs.length; ++i) {
    if (c) c = 0;
    fs[i].apply(this, arguments);
  }
}

// Fast path, no test, inside the fast path of call: the function to call is
// the receiver of the apply, target, not the object apply was loaded from.
function viaCall(holder, target) {
  return holder.apply.call(target, this, arguments);
}

// No fast path for the apply: after the fast path of call, the object is
// both the receiver of the apply and its argument list.
function callOnArguments(h) {
  return h.apply.call(arguments, this, arguments);
}
```

### `test/BCGen/SH/apply-arguments-fastpath.js`

```js
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// RUN: %shermes -O -verify-ir -dump-lir %s | %FileCheckOrRegen --match-full-lines %s

// The native backend gives f.apply(x, arguments) the same fast path as the
// bytecode backend (test/BCGen/HBC/apply-arguments-fastpath-sites.js). Its
// calls are still CallInst when the arguments object is lowered.

// Fast path at both calls; the second tests the lazy arguments register.
function two(f, g) {
  f.apply(this, arguments);
  return g.apply(this, arguments);
}

// No fast path: the object is created before the call.
function stored(f) {
  arguments[0] = 12;
  return f.apply(this, arguments);
}
```

### `test/hermes/apply-arguments-forward.js`

```js
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// RUN: %hermes -O0 %s | %FileCheck --match-full-lines %s
// RUN: %hermes -O %s | %FileCheck --match-full-lines %s
// RUN: %shermes -O -exec %s | %FileCheck --match-full-lines %s

// f.apply(x, arguments) forwards the frame's arguments while the arguments
// object has not been created, and the object once it has. Every case below
// makes the two differ, so forwarding the frame where the object was due
// prints different values. -O0 has no fast path and is the reference.

// What a target received: its receiver's name, then its arguments, with
// functions and objects shown by kind.
function fmt(v) {
  if (typeof v === 'function') return 'fn';
  if (typeof v === 'object' && v !== null) return 'obj';
  return String(v);
}
function show() {
  var parts = [];
  for (var i = 0; i < arguments.length; ++i) parts.push(fmt(arguments[i]));
  print('show', this && this.name, arguments.length, parts.join(','));
  return arguments.length;
}

// A target whose own apply changes the arguments object it is handed.
function mut() {}
mut.apply = function (t, a) {
  a[0] = 42;
};
// The same, and it also grows the object.
function grow() {}
grow.apply = function (t, a) {
  a[a.length] = 'more';
  a.length = a.length + 1;
};

var self = {name: 'self'};

print('loop');
// CHECK-LABEL: loop
// One site that runs twice. The first run hands the object to mut.apply;
// the second must forward the changed object.
function loop(fs) {
  for (var i = 0; i < fs.length; ++i) fs[i].apply(this, arguments);
}
loop.call(self, [mut, show]);
// CHECK-NEXT: show self 1 42
loop.call(self, [show, show], 'p');
// CHECK-NEXT: show self 2 obj,p
// CHECK-NEXT: show self 2 obj,p

print('two');
// CHECK-LABEL: two
function two(f, g) {
  f.apply(this, arguments);
  return g.apply(this, arguments);
}
two.call(self, show, show, 'p');
// CHECK-NEXT: show self 3 fn,fn,p
// CHECK-NEXT: show self 3 fn,fn,p
two.call(self, mut, show, 'p');
// CHECK-NEXT: show self 3 42,fn,p
two.call(self, grow, show, 'p');
// CHECK-NEXT: show self 4 fn,fn,p,more
two.call(self, show, mut, 'p');
// CHECK-NEXT: show self 3 fn,fn,p

print('identity');
// CHECK-LABEL: identity
// Two slow forwards hand out the same object.
var saved;
function keep() {}
keep.apply = function (t, a) {
  saved = a;
};
function same() {}
same.apply = function (t, a) {
  print(saved === a, a.length);
};
two(keep, same, 'p');
// CHECK-NEXT: true 3

print('getter');
// CHECK-LABEL: getter
// An index out of range whose property is an accessor creates the object and
// passes it to the getter as this.
Object.defineProperty(Object.prototype, 5, {
  get: function () {
    this[0] = 'G';
    return 1;
  },
  configurable: true,
});
function afterGetter(f) {
  var x = arguments[5];
  return f.apply(this, arguments) + x;
}
print(afterGetter.call(self, show, 'p'));
// CHECK-NEXT: show self 2 G,p
// CHECK-NEXT: 3
delete Object.prototype[5];
// The same read without the accessor leaves the frame in charge.
print(afterGetter.call(self, show, 'p'));
// CHECK-NEXT: show self 2 fn,p
// CHECK-NEXT: NaN
function afterIndex(f) {
  var x = arguments[1];
  return f.apply(this, arguments) + x;
}
print(afterIndex.call(self, show, 'p'));
// CHECK-NEXT: show self 2 fn,p
// CHECK-NEXT: 2p
function afterLength(f) {
  if (arguments.length > 1) return f.apply(this, arguments);
  return -1;
}
print(afterLength.call(self, show, 'p'), afterLength.call(self, show));
// CHECK-NEXT: show self 2 fn,p
// CHECK-NEXT: 2 -1

print('phi');
// CHECK-LABEL: phi
// The object reaches a variable through a phi and is changed through it.
function viaPhi(f, c, o) {
  var a = c ? arguments : o;
  a[0] = 42;
  return f.apply(this, arguments);
}
viaPhi.call(self, show, true, {});
// CHECK-NEXT: show self 3 42,true,obj
viaPhi.call(self, show, false, {});
// CHECK-NEXT: show self 3 fn,false,obj

print('try');
// CHECK-LABEL: try
// The slow forward in the loop creates the object, its target changes it and
// throws; no edge of the block graph leads from the loop to the handler.
function thrower() {}
thrower.apply = function (t, a) {
  a[0] = 42;
  throw new Error('thrown');
};
function tryLoop(f, g) {
  try {
    while (true) f.apply(this, arguments);
  } catch (e) {
    return g.apply(this, arguments);
  }
}
tryLoop.call(self, thrower, show);
// CHECK-NEXT: show self 2 42,fn
// A forward before an unrelated try.
function thenTry(f, g) {
  var r = f.apply(this, arguments);
  try {
    g();
  } catch (e) {
    r += 100;
  }
  return r;
}
print(thenTry.call(self, show, null));
// CHECK-NEXT: show self 2 fn,null
// CHECK-NEXT: 102

print('arms');
// CHECK-LABEL: arms
function change(a) {
  a[0] = 42;
}
// Reified on one arm only.
function oneArm(f, g, c) {
  if (c) g(arguments);
  return f.apply(this, arguments);
}
oneArm.call(self, show, change, true);
// CHECK-NEXT: show self 3 42,fn,true
oneArm.call(self, show, change, false);
// CHECK-NEXT: show self 3 fn,fn,false
// Reified on both arms.
function bothArms(f, g, h, c) {
  if (c) g(arguments);
  else h(arguments);
  return f.apply(this, arguments);
}
bothArms.call(self, show, change, change, true);
// CHECK-NEXT: show self 4 42,fn,fn,true
bothArms.call(self, show, change, change, false);
// CHECK-NEXT: show self 4 42,fn,fn,false
// Reified before the forward.
function stored(f) {
  arguments[0] = 12;
  return f.apply(this, arguments);
}
stored.call(self, show, 'p');
// CHECK-NEXT: show self 2 12,p

// The object is created two blocks before the forward.
function far(f, g, c, d) {
  if (c) g(arguments);
  if (d) g([]);
  return f.apply(this, arguments);
}
far.call(self, show, change, true, false);
// CHECK-NEXT: show self 4 42,fn,true,false
far.call(self, show, change, true, true);
// CHECK-NEXT: show self 4 42,fn,true,true
far.call(self, show, change, false, true);
// CHECK-NEXT: show self 4 fn,fn,false,true
// The way from the forward back to itself goes through other blocks.
function loopFar(fs, c) {
  for (var i = 0; i < fs.length; ++i) {
    if (c) c = 0;
    fs[i].apply(this, arguments);
  }
}
loopFar.call(self, [mut, show], 1);
// CHECK-NEXT: show self 2 42,1

print('results');
// CHECK-LABEL: results
// The fast and the slow path produce different values.
function fast() {
  return 'fast' + arguments.length;
}
function slow() {}
slow.apply = function (t, a) {
  return 'slow' + a.length;
};
function ret(f) {
  return f.apply(this, arguments);
}
print(ret(fast, 1), ret(slow, 1, 2));
// CHECK-NEXT: fast2 slow3
function sum(f, g) {
  return f.apply(this, arguments) + '+' + g.apply(this, arguments);
}
print(sum(fast, fast), sum(fast, slow), sum(slow, fast), sum(slow, slow));
// CHECK-NEXT: fast2+fast2 fast2+slow2 slow2+fast2 slow2+slow2
// The forward is on one arm; its result and the arguments object each meet
// another value after the arms join.
function arm(f, c, o) {
  var r, a;
  if (c) {
    r = f.apply(this, arguments);
    a = arguments;
  } else {
    r = 'none';
    a = o;
  }
  return r + ':' + a.length;
}
print(arm(fast, true, [1]), arm(slow, true, [1]), arm(fast, false, [1]));
// CHECK-NEXT: fast3:3 slow3:3 none:1

print('strict');
// CHECK-LABEL: strict
// The object a slow forward creates is the function's own kind.
function probe() {}
probe.apply = function (t, a) {
  try {
    return typeof a.callee;
  } catch (e) {
    return e.name;
  }
};
function looseFwd(f) {
  return f.apply(this, arguments);
}
function strictFwd(f) {
  'use strict';
  return f.apply(this, arguments);
}
print(looseFwd(probe), strictFwd(probe), looseFwd(fast), strictFwd(fast, 1));
// CHECK-NEXT: function TypeError fast1 fast2

print('shapes');
// CHECK-LABEL: shapes
// Calls that look like a forward and are not one.
function ctor(f) {
  return new f.apply(this, arguments);
}
try {
  ctor(show);
} catch (e) {
  print(e.name);
}
// CHECK-NEXT: TypeError
function asThis(f) {
  return f.apply(arguments, arguments);
}
function thisLength() {
  return this.length + arguments.length;
}
print(asThis(thisLength, 1, 2));
// CHECK-NEXT: 6
function asReceiver(f) {
  return f.apply(arguments, []);
}
print(asReceiver(thisLength, 1, 2));
// CHECK-NEXT: 3
// The function called is the receiver of the apply, not the object the
// apply was loaded from.
function holder() {
  return 'holder';
}
function ownApply() {
  return 'ownApply';
}
ownApply.apply = function (t, a) {
  return 'own ' + (this === fast) + ' ' + a.length;
};
function viaCall(h, target) {
  return h.apply.call(target, this, arguments);
}
print(viaCall(holder, fast), viaCall(ownApply, fast), viaCall(holder, show));
// CHECK-NEXT: show undefined 2 fn,fn
// CHECK-NEXT: fast2 own true 2 2
// The object is both the receiver of the apply and its argument list.
function callOnArguments(h) {
  return h.apply.call(arguments, this, arguments);
}
print(callOnArguments(ownApply, 1));
// CHECK-NEXT: own false 2
try {
  callOnArguments(holder);
} catch (e) {
  print(e.name);
}
// CHECK-NEXT: TypeError

print('closures');
// CHECK-LABEL: closures
// An arrow function forwards the arguments of the function around it.
function viaArrow(f) {
  var g = () => f.apply(this, arguments);
  return g();
}
print(viaArrow.call(self, show, 'p'));
// CHECK-NEXT: show self 2 fn,p
// CHECK-NEXT: 2
function arrowChanges(f) {
  var g = () => {
    arguments[0] = 42;
  };
  g();
  return f.apply(this, arguments);
}
arrowChanges.call(self, show, 'p');
// CHECK-NEXT: show self 2 42,p

print('control');
// CHECK-LABEL: control
function inFinally(f, g) {
  try {
    g.apply(this, arguments);
  } finally {
    f.apply(this, arguments);
  }
}
inFinally.call(self, show, mut, 'p');
// CHECK-NEXT: show self 3 42,fn,p
try {
  inFinally.call(self, show, thrower, 'p');
} catch (e) {
  print(e.message);
}
// CHECK-NEXT: show self 3 42,fn,p
// CHECK-NEXT: thrown
function inSwitch(f, k) {
  switch (k) {
    case 1:
      arguments[1] = 'one';
    case 2:
      return f.apply(this, arguments);
  }
  return -1;
}
print(inSwitch.call(self, show, 1), inSwitch.call(self, show, 2), inSwitch(show, 3));
// CHECK-NEXT: show self 2 fn,one
// CHECK-NEXT: show self 2 fn,2
// CHECK-NEXT: 2 2 -1

print('generators');
// CHECK-LABEL: generators
function* gen(f) {
  yield f.apply(this, arguments);
  yield f.apply(this, arguments);
}
var it = gen.call(self, show, 'p');
it.next();
// CHECK-NEXT: show self 2 fn,p
it.next();
// CHECK-NEXT: show self 2 fn,p
async function asyncFwd(f) {
  return f.apply(this, arguments);
}
asyncFwd.call(self, show, 'p', 'q').then(function (v) {
  print('async', v);
});
print('end');
// CHECK-NEXT: show self 3 fn,p,q
// CHECK-NEXT: end
// CHECK-NEXT: async 3
```

### `test/hermes/apply-arguments-forward-location.js`

```js
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// RUN: %hermes -O %s | %FileCheck --match-full-lines %s

// The fast path of f.apply(x, arguments) reports the source position of the
// call it replaces, not that of an earlier use of arguments.

function thrower() {
  throw new Error('thrown');
}

function forward(f) {
  var n = arguments.length;
  var first = arguments[0];
  if (n < 0) return first;
  return f.apply(this, arguments);
}

try {
  forward(thrower);
} catch (e) {
  var lines = e.stack.split('\n');
  for (var i = 1; i < 4; ++i)
    print(lines[i].trim().replace(/\(.*:([0-9]+):([0-9]+)\)/, '($1:$2)'));
}
// CHECK: at thrower (14:18)
// CHECK-NEXT: at apply (native)
// CHECK-NEXT: at forward (21:17)
```

### `test/jit/apply-arguments-forward.js`

```js
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Run the apply-arguments-forward test under the JIT, where the fast path
// of f.apply(x, arguments) is _jit_forward_arguments.
// RUN: %hermes -O -Xjit=force -Xjit-crash-on-error %S/../hermes/apply-arguments-forward.js | %FileCheck --match-full-lines %S/../hermes/apply-arguments-forward.js
// REQUIRES: jit
```

### `test/jit/forward-arguments-sites.js`

```js
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// RUN: %hermes -O -fno-inline -Xjit=off %s | %FileCheck --match-full-lines %s
// RUN: %hermes -O -fno-inline -Xjit=force -Xjit-crash-on-error %s | %FileCheck --match-full-lines %s
// RUN: %hermes -O -fno-inline -Xjit=force -Xjit-crash-on-error -Xjit-emit-counters %s 2>&1 | %FileCheck --check-prefix=CNT %s
// REQUIRES: jit

// Which f.apply(x, arguments) sites take the fast path. The values a target
// receives cannot tell a fast forward from a slow one that was not needed;
// the JIT's count of forwards made (_jit_forward_arguments) can. Each case
// states how many it adds, and the CNT run checks the total.
//
// Forwards: two 2*5 = 10, loop 3*4 = 12, read 5, accessor 0, arm 5 + 0,
// stored 0, call 5: 37.

var sum = 0;
function add() {
  for (var i = 0; i < arguments.length; ++i)
    if (typeof arguments[i] === 'number') sum += arguments[i];
  return sum;
}

// Two forwards: both are fast while neither has created the object.
function two(f, g) {
  f.apply(this, arguments);
  return g.apply(this, arguments);
}
for (var i = 0; i < 5; ++i) two(add, add, 1);
print('two', sum);
// CHECK: two 10

// A forward in a loop: every iteration is fast.
function loop(fs) {
  for (var i = 0; i < fs.length; ++i) fs[i].apply(this, arguments);
}
sum = 0;
for (var i = 0; i < 4; ++i) loop([add, add, add], 1);
print('loop', sum);
// CHECK-NEXT: loop 12

// Reading an argument that exists does not create the object.
function read(f) {
  var x = arguments[1];
  return f.apply(this, arguments) + x;
}
sum = 0;
for (var i = 0; i < 5; ++i) read(add, 1);
print('read', sum);
// CHECK-NEXT: read 5

// Reading an index that resolves to an accessor creates it: no fast forward.
Object.defineProperty(Object.prototype, 5, {
  get: function () {
    return 0;
  },
  configurable: true,
});
function accessor(f) {
  var x = arguments[5];
  return f.apply(this, arguments) + x;
}
sum = 0;
for (var i = 0; i < 5; ++i) accessor(add, 1);
print('accessor', sum);
// CHECK-NEXT: accessor 5
delete Object.prototype[5];

// The object is created on one arm only: fast when that arm is not taken.
function ignore(a) {}
function arm(f, c) {
  if (c) ignore(arguments);
  return f.apply(this, arguments);
}
sum = 0;
for (var i = 0; i < 5; ++i) arm(add, false, 1);
for (var i = 0; i < 5; ++i) arm(add, true, 1);
print('arm', sum);
// CHECK-NEXT: arm 10

// The object is created before the forward on every path: never fast.
function stored(f) {
  arguments[1] = 2;
  return f.apply(this, arguments);
}
sum = 0;
for (var i = 0; i < 5; ++i) stored(add, 1);
print('stored', sum);
// CHECK-NEXT: stored 10

// Inside the fast path of call: the function called is the receiver of the
// apply, add, not the object the apply was loaded from.
function holder() {}
function viaCall(h, target) {
  return h.apply.call(target, this, arguments);
}
sum = 0;
for (var i = 0; i < 5; ++i) viaCall(holder, add, 1);
print('call', sum);
// CHECK-NEXT: call 5

// CNT: NumForwardedCalls: 37{{$}}
```

## Appendix: reference implementation

The trial's diff against the parent commit (`$S/plan/reference.patch`).

```diff
diff --git a/include/hermes/BCGen/HBC/Passes.h b/include/hermes/BCGen/HBC/Passes.h
index 1b5c9ecf0..1214adaff 100644
--- a/include/hermes/BCGen/HBC/Passes.h
+++ b/include/hermes/BCGen/HBC/Passes.h
@@ -15,6 +15,8 @@
 #include "hermes/BCGen/MovElimination.h"
 #include "hermes/BCGen/RegAlloc.h"
 
+#include "llvh/ADT/DenseMap.h"
+
 namespace hermes {
 namespace hbc {
 
@@ -39,12 +41,45 @@ class LoadConstants : public FunctionPass {
 };
 
 // Lower uses of the JS `arguments` array into HBC*Arguments* instructions.
+// The arguments object is created lazily: a stack slot, the lazy register,
+// holds undefined until an instruction needs the object. When optimizing, a
+// call f.apply(x, arguments) gets a fast path that forwards the frame's
+// arguments (HermesBuiltin.applyArguments), taken while the register is
+// still undefined and f.apply is the builtin.
 class LowerArgumentsArray : public FunctionPass {
  private:
+  /// Whether to give f.apply(x, arguments) a fast path.
+  bool optimize_;
+
   CreateArgumentsInst *getCreateArgumentsInst(Function *F);
 
+  /// Find the users of \p createArguments that get the fast path. A call of
+  /// the form f.apply(x, arguments) is one unless every path to it from the
+  /// entry of \p F passes a user that creates the object unconditionally.
+  /// Must run after the property loads from \p createArguments have been
+  /// rewritten to use \p lazyReg, and before any block is split.
+  /// \param[out] sites maps each such call to whether it has to test the lazy
+  ///   register: false when no instruction that may create the object can
+  ///   execute before the call.
+  void findForwardSites(
+      Function *F,
+      CreateArgumentsInst *createArguments,
+      AllocStackInst *lazyReg,
+      llvh::SmallDenseMap<Instruction *, bool, 4> &sites);
+
+  /// Replace \p call, a call found by findForwardSites, with the fast path,
+  /// the original call behind a reify of \p lazyReg, and a phi of the two
+  /// results. \p needsTest adds the test of \p lazyReg in front.
+  void lowerForwardSite(
+      IRBuilder &builder,
+      BaseCallInst *call,
+      AllocStackInst *lazyReg,
+      bool isStrict,
+      bool needsTest);
+
  public:
-  explicit LowerArgumentsArray() : FunctionPass("LowerArgumentsArray") {}
+  explicit LowerArgumentsArray(bool optimize)
+      : FunctionPass("LowerArgumentsArray"), optimize_(optimize) {}
   ~LowerArgumentsArray() override = default;
   bool runOnFunction(Function *F) override;
 };
diff --git a/lib/BCGen/HBC/LoweringPipelines.cpp b/lib/BCGen/HBC/LoweringPipelines.cpp
index 700b65791..0c26382df 100644
--- a/lib/BCGen/HBC/LoweringPipelines.cpp
+++ b/lib/BCGen/HBC/LoweringPipelines.cpp
@@ -66,7 +66,7 @@ void lowerModuleIR(Module *M, const BytecodeGenerationOptions &options) {
   // Lower AllocObjectLiteral into a mixture of LIRAllocObjectFromBufferInst,
   // AllocObjectInst, DefineOwnPropertyInst and StorePropertyInst.
   PM.addPass(new LowerAllocObjectLiteral());
-  PM.addPass(new LowerArgumentsArray());
+  PM.addPass(new LowerArgumentsArray(options.optimizationEnabled));
   PM.addPass(new LimitAllocArray(UINT16_MAX));
   PM.addPass(new DedupReifyArguments());
   PM.addPass(new LowerSwitchIntoJumpTables());
diff --git a/lib/BCGen/HBC/Passes.cpp b/lib/BCGen/HBC/Passes.cpp
index c5de0b07e..c791f506a 100644
--- a/lib/BCGen/HBC/Passes.cpp
+++ b/lib/BCGen/HBC/Passes.cpp
@@ -15,6 +15,7 @@
 #include "hermes/BCGen/MovElimination.h"
 #include "hermes/BCGen/RegAlloc.h"
 #include "hermes/IR/IRUtils.h"
+#include "hermes/Optimizer/Scalar/Utils.h"
 #include "hermes/Support/Statistic.h"
 
 #include "llvh/ADT/SetVector.h"
@@ -362,6 +363,190 @@ CreateArgumentsInst *LowerArgumentsArray::getCreateArgumentsInst(Function *F) {
   return nullptr;
 }
 
+/// \return true if \p user has the form f.apply(x, arguments): a call with no
+/// new.target and exactly `this` and two more arguments, the last being
+/// \p createArguments, which is no other operand of the call, and whose callee
+/// is a load of the property "apply".
+static bool isForwardCandidate(
+    Instruction *user,
+    CreateArgumentsInst *createArguments) {
+  if (!llvh::isa<CallInst>(user) && !llvh::isa<HBCCallNInst>(user))
+    return false;
+  auto *call = llvh::cast<BaseCallInst>(user);
+  if (!llvh::isa<LiteralUndefined>(call->getNewTarget()))
+    return false;
+  if (call->getNumArguments() != 3 || call->getArgument(2) != createArguments)
+    return false;
+  unsigned uses = 0;
+  for (unsigned i = 0, e = user->getNumOperands(); i < e; ++i)
+    uses += user->getOperand(i) == createArguments;
+  if (uses != 1)
+    return false;
+  auto *load = llvh::dyn_cast<BaseLoadPropertyInst>(call->getCallee());
+  if (!load)
+    return false;
+  auto *prop = llvh::dyn_cast<LiteralString>(load->getProperty());
+  return prop && prop->getValue().str() == "apply";
+}
+
+void LowerArgumentsArray::findForwardSites(
+    Function *F,
+    CreateArgumentsInst *createArguments,
+    AllocStackInst *lazyReg,
+    llvh::SmallDenseMap<Instruction *, bool, 4> &sites) {
+  // The calls of the form f.apply(x, arguments), and the other users, which
+  // get an unconditional reify in front.
+  llvh::SmallPtrSet<Instruction *, 8> candidates;
+  llvh::SmallPtrSet<Instruction *, 8> unconditional;
+  // Every instruction that may write the lazy register.
+  llvh::SmallPtrSet<Instruction *, 8> reifyPoints;
+  for (Instruction *user : createArguments->getUsers()) {
+    if (auto *phi = llvh::dyn_cast<PhiInst>(user)) {
+      // The reify goes on the edge from each predecessor that passes
+      // the arguments object.
+      for (unsigned i = 0, e = phi->getNumEntries(); i < e; ++i) {
+        auto entry = phi->getEntry(i);
+        if (entry.first == createArguments)
+          reifyPoints.insert(entry.second->getTerminator());
+      }
+      continue;
+    }
+    reifyPoints.insert(user);
+    if (isForwardCandidate(user, createArguments))
+      candidates.insert(user);
+    else
+      unconditional.insert(user);
+  }
+  if (candidates.empty())
+    return;
+  for (Instruction *user : lazyReg->getUsers()) {
+    if (llvh::isa<HBCGetArgumentsPropByValInst>(user))
+      reifyPoints.insert(user);
+  }
+
+  // A candidate is a site unless every path to it from the entry passes an
+  // unconditional reify. Walk from the entry, stopping at the first
+  // unconditional reify of each block.
+  llvh::SmallPtrSet<BasicBlock *, 16> visited;
+  llvh::SmallVector<BasicBlock *, 16> worklist;
+  visited.insert(&F->front());
+  worklist.push_back(&F->front());
+  while (!worklist.empty()) {
+    BasicBlock *BB = worklist.pop_back_val();
+    bool blocked = false;
+    for (Instruction &I : *BB) {
+      if (unconditional.count(&I)) {
+        blocked = true;
+        break;
+      }
+      if (candidates.count(&I))
+        sites.try_emplace(&I, true);
+    }
+    if (blocked)
+      continue;
+    for (BasicBlock *succ : successors(BB)) {
+      if (visited.insert(succ).second)
+        worklist.push_back(succ);
+    }
+  }
+  if (sites.empty())
+    return;
+
+  // The register test of a site can be dropped when no reify point can
+  // execute before the site. A call that throws inside a try reaches the
+  // handler by an edge the block graph does not have, so keep every test
+  // in a function that has a try.
+  for (BasicBlock &BB : *F) {
+    if (llvh::isa<TryStartInst>(BB.getTerminator()))
+      return;
+  }
+  // The blocks reachable, by one or more edges, from a block that has a
+  // reify point.
+  visited.clear();
+  for (Instruction *point : reifyPoints) {
+    for (BasicBlock *succ : successors(point->getParent())) {
+      if (visited.insert(succ).second)
+        worklist.push_back(succ);
+    }
+  }
+  while (!worklist.empty()) {
+    BasicBlock *BB = worklist.pop_back_val();
+    for (BasicBlock *succ : successors(BB)) {
+      if (visited.insert(succ).second)
+        worklist.push_back(succ);
+    }
+  }
+  for (auto &site : sites) {
+    BasicBlock *BB = site.first->getParent();
+    if (visited.count(BB))
+      continue;
+    // Is there a reify point before the site in its own block?
+    bool earlier = false;
+    for (Instruction &I : *BB) {
+      if (&I == site.first)
+        break;
+      if (reifyPoints.count(&I)) {
+        earlier = true;
+        break;
+      }
+    }
+    site.second = earlier;
+  }
+}
+
+void LowerArgumentsArray::lowerForwardSite(
+    IRBuilder &builder,
+    BaseCallInst *call,
+    AllocStackInst *lazyReg,
+    bool isStrict,
+    bool needsTest) {
+  Function *F = call->getFunction();
+  builder.setLocation(call->getLocation());
+
+  BasicBlock *oldBB = call->getParent();
+  BasicBlock *newBB = splitBasicBlock(oldBB, call->getIterator());
+  BasicBlock *slowBB = builder.createBasicBlock(F);
+  BasicBlock *fastBB = builder.createBasicBlock(F);
+
+  builder.setInsertionBlock(oldBB);
+  if (needsTest) {
+    // The register holds undefined or the arguments object.
+    BasicBlock *checkBB = builder.createBasicBlock(F);
+    builder.createCondBranchInst(
+        builder.createLoadStackInst(lazyReg), slowBB, checkBB);
+    builder.setInsertionBlock(checkBB);
+  }
+  builder.createBranchIfBuiltinInst(
+      BuiltinMethod::HermesBuiltin_functionPrototypeApply,
+      call->getCallee(),
+      fastBB,
+      slowBB);
+
+  builder.setInsertionBlock(fastBB);
+  auto *fastCall = builder.createCallBuiltinInst(
+      BuiltinMethod::HermesBuiltin_applyArguments,
+      {call->getThis(), call->getArgument(1)});
+  builder.createBranchInst(newBB);
+
+  builder.setInsertionBlock(slowBB);
+  if (isStrict)
+    builder.createLIRReifyArgumentsStrictInst(lazyReg);
+  else
+    builder.createLIRReifyArgumentsLooseInst(lazyReg);
+  auto *array = builder.createUnionNarrowTrustedInst(
+      builder.createLoadStackInst(lazyReg), Type::createObject());
+  auto *branchToNew = builder.createBranchInst(newBB);
+  call->moveBefore(branchToNew);
+  call->setArgument(array, 2);
+
+  builder.setInsertionPoint(&*newBB->begin());
+  auto *phi = builder.createPhiInst();
+  phi->setType(call->getType());
+  call->replaceAllUsesWith(phi);
+  phi->addEntry(fastCall, fastBB);
+  phi->addEntry(call, slowBB);
+}
+
 bool LowerArgumentsArray::runOnFunction(Function *F) {
   IRBuilder builder(F);
   movePastFirstInBlock(builder, &*F->begin());
@@ -412,10 +597,26 @@ bool LowerArgumentsArray::runOnFunction(Function *F) {
     }
   }
 
+  // The f.apply(x, arguments) calls that get a fast path, and whether each
+  // needs to test the lazy register first. Found before any block is split.
+  llvh::SmallDenseMap<Instruction *, bool, 4> sites;
+  if (optimize_)
+    findForwardSites(F, createArguments, lazyReg, sites);
+
   uniqueUsers.clear();
   uniqueUsers.insert(
       createArguments->getUsers().begin(), createArguments->getUsers().end());
   for (Instruction *user : uniqueUsers) {
+    auto site = sites.find(user);
+    if (site != sites.end()) {
+      lowerForwardSite(
+          builder,
+          llvh::cast<BaseCallInst>(user),
+          lazyReg,
+          isStrict,
+          site->second);
+      continue;
+    }
     if (auto *phi = llvh::dyn_cast<PhiInst>(user)) {
       // We have to insert another branch where we can reify the value.
       for (int i = 0, n = phi->getNumEntries(); i < n; i++) {
diff --git a/lib/BCGen/SH/SH.cpp b/lib/BCGen/SH/SH.cpp
index 66dc63008..69da69264 100644
--- a/lib/BCGen/SH/SH.cpp
+++ b/lib/BCGen/SH/SH.cpp
@@ -2761,7 +2761,7 @@ bool lowerModuleIR(Module *M, bool optimize) {
   PM.addPass(createLowerBuiltinCalls());
   PM.addPass(new LowerNumericProperties());
   PM.addPass(new LowerAllocObjectLiteral());
-  PM.addPass(new hbc::LowerArgumentsArray());
+  PM.addPass(new hbc::LowerArgumentsArray(optimize));
   PM.addPass(new LimitAllocArray(UINT16_MAX));
   PM.addPass(new hbc::DedupReifyArguments());
   // TODO Consider supporting LowerSwitchIntoJumpTables for optimization
diff --git a/lib/Optimizer/Scalar/LowerBuiltinCalls.cpp b/lib/Optimizer/Scalar/LowerBuiltinCalls.cpp
index 0735b4383..abb67894f 100644
--- a/lib/Optimizer/Scalar/LowerBuiltinCalls.cpp
+++ b/lib/Optimizer/Scalar/LowerBuiltinCalls.cpp
@@ -57,8 +57,6 @@ class LowerBuiltinCallsContext {
   /// Identifier of "HermesInternal".
   const Identifier hermesInternalID;
 
-  /// Identifier of "apply".
-  const Identifier applyID;
   /// Identifier of "call".
   const Identifier callID;
 
@@ -76,7 +74,6 @@ class LowerBuiltinCallsContext {
 
 LowerBuiltinCallsContext::LowerBuiltinCallsContext(StringTable &strTab)
     : hermesInternalID(strTab.getIdentifier("HermesInternal")),
-      applyID(strTab.getIdentifier("apply")),
       callID(strTab.getIdentifier("call")) {
   // First insert all objects.
   int objIndex = 0;
@@ -94,7 +91,6 @@ LowerBuiltinCallsContext::LowerBuiltinCallsContext(StringTable &strTab)
       BuiltinMethod::object##_##name;
 #include "hermes/FrontEndDefs/Builtins.def"
 
-  calleeNamesToTryOptimize_.insert(applyID);
   calleeNamesToTryOptimize_.insert(callID);
 }
 
@@ -298,50 +294,6 @@ static bool tryOptimizeKnownCallable(
     return true;
   }
 
-  if (propLit->getValue() == builtins.applyID &&
-      callInst->getNumArguments() == 3 &&
-      llvh::isa<CreateArgumentsInst>(callInst->getArgument(2)) &&
-      callInst->getArgument(2)->hasOneUser()) {
-    // We require that the CreateArgumentsInst has only one user: this call.
-    // LoadProperty may invoke a getter on Object.prototype and leak arguments.
-    // Other calls must be validated to be safe as well.
-    // TODO: Handle more complex cases.
-
-    // Add a fast path for "apply(thisVal, arguments)"
-    // by splitting the basic block and trying to do a "fast apply" by copying
-    // the arguments directly via HermesBuiltin_applyArguments.
-    BasicBlock *oldBB = callInst->getParent();
-    BasicBlock *newBB = splitBasicBlock(oldBB, callInst->getIterator());
-
-    BasicBlock *slowBB = builder.createBasicBlock(F);
-    BasicBlock *fastBB = builder.createBasicBlock(F);
-
-    builder.setInsertionBlock(oldBB);
-    builder.createBranchIfBuiltinInst(
-        BuiltinMethod::HermesBuiltin_functionPrototypeApply,
-        callInst->getCallee(),
-        fastBB,
-        slowBB);
-
-    builder.setInsertionBlock(fastBB);
-    auto *fastCall = builder.createCallBuiltinInst(
-        BuiltinMethod::HermesBuiltin_applyArguments,
-        {callInst->getThis(), callInst->getArgument(1)});
-    builder.createBranchInst(newBB);
-
-    builder.setInsertionBlock(slowBB);
-    auto *branchToNew = builder.createBranchInst(newBB);
-    callInst->moveBefore(branchToNew);
-
-    builder.setInsertionPoint(&*newBB->begin());
-    auto *phi = builder.createPhiInst();
-    callInst->replaceAllUsesWith(phi);
-    phi->addEntry(fastCall, fastBB);
-    phi->addEntry(callInst, slowBB);
-
-    return true;
-  }
-
   return false;
 }
 
```
