/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// RUN: %hermesc -O -target=HBC -verify-ir -dump-lir %s | %FileCheckOrRegen --match-full-lines %s
// RUN: %hermesc -O0 -target=HBC -verify-ir -dump-lir %s | %FileCheck --check-prefix=O0 %s
// RUN: %hermesc -O -target=HBC -verify-ir -dump-lir %s | %FileCheck --check-prefix=NOFP %s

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

// The functions that must get no fast path, whatever the generated
// expectations below say.
// NOFP-LABEL: function bothArms(
// NOFP-NOT: HermesBuiltin.applyArguments
// NOFP-LABEL: function oneArm(
// NOFP-LABEL: function ctor(
// NOFP-NOT: HermesBuiltin.applyArguments
// NOFP-LABEL: function far(
// NOFP-LABEL: function callOnArguments(
// NOFP-NOT: HermesBuiltin.applyArguments

// Auto-generated content below. Please do not modify manually.

// CHECK:function global(): undefined
// CHECK-NEXT:%BB0:
// CHECK-NEXT:       DeclareGlobalVarInst "two": string
// CHECK-NEXT:       DeclareGlobalVarInst "loop": string
// CHECK-NEXT:       DeclareGlobalVarInst "afterLength": string
// CHECK-NEXT:       DeclareGlobalVarInst "afterIndex": string
// CHECK-NEXT:       DeclareGlobalVarInst "afterPhi": string
// CHECK-NEXT:       DeclareGlobalVarInst "thenTry": string
// CHECK-NEXT:       DeclareGlobalVarInst "tryLoop": string
// CHECK-NEXT:       DeclareGlobalVarInst "bothArms": string
// CHECK-NEXT:       DeclareGlobalVarInst "oneArm": string
// CHECK-NEXT:       DeclareGlobalVarInst "ctor": string
// CHECK-NEXT:        DeclareGlobalVarInst "asThis": string
// CHECK-NEXT:        DeclareGlobalVarInst "notApply": string
// CHECK-NEXT:        DeclareGlobalVarInst "extra": string
// CHECK-NEXT:        DeclareGlobalVarInst "asReceiver": string
// CHECK-NEXT:        DeclareGlobalVarInst "far": string
// CHECK-NEXT:        DeclareGlobalVarInst "loopFar": string
// CHECK-NEXT:        DeclareGlobalVarInst "viaCall": string
// CHECK-NEXT:        DeclareGlobalVarInst "callOnArguments": string
// CHECK-NEXT:  %18 = LIRGetGlobalObjectInst (:object)
// CHECK-NEXT:  %19 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:  %20 = CreateFunctionInst (:object) %19: undefined, empty: any, %two(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %20: object, %18: object, "two": string
// CHECK-NEXT:  %22 = CreateFunctionInst (:object) %19: undefined, empty: any, %loop(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %22: object, %18: object, "loop": string
// CHECK-NEXT:  %24 = CreateFunctionInst (:object) %19: undefined, empty: any, %afterLength(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %24: object, %18: object, "afterLength": string
// CHECK-NEXT:  %26 = CreateFunctionInst (:object) %19: undefined, empty: any, %afterIndex(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %26: object, %18: object, "afterIndex": string
// CHECK-NEXT:  %28 = CreateFunctionInst (:object) %19: undefined, empty: any, %afterPhi(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %28: object, %18: object, "afterPhi": string
// CHECK-NEXT:  %30 = CreateFunctionInst (:object) %19: undefined, empty: any, %thenTry(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %30: object, %18: object, "thenTry": string
// CHECK-NEXT:  %32 = CreateFunctionInst (:object) %19: undefined, empty: any, %tryLoop(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %32: object, %18: object, "tryLoop": string
// CHECK-NEXT:  %34 = CreateFunctionInst (:object) %19: undefined, empty: any, %bothArms(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %34: object, %18: object, "bothArms": string
// CHECK-NEXT:  %36 = CreateFunctionInst (:object) %19: undefined, empty: any, %oneArm(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %36: object, %18: object, "oneArm": string
// CHECK-NEXT:  %38 = CreateFunctionInst (:object) %19: undefined, empty: any, %ctor(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %38: object, %18: object, "ctor": string
// CHECK-NEXT:  %40 = CreateFunctionInst (:object) %19: undefined, empty: any, %asThis(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %40: object, %18: object, "asThis": string
// CHECK-NEXT:  %42 = CreateFunctionInst (:object) %19: undefined, empty: any, %notApply(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %42: object, %18: object, "notApply": string
// CHECK-NEXT:  %44 = CreateFunctionInst (:object) %19: undefined, empty: any, %extra(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %44: object, %18: object, "extra": string
// CHECK-NEXT:  %46 = CreateFunctionInst (:object) %19: undefined, empty: any, %asReceiver(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %46: object, %18: object, "asReceiver": string
// CHECK-NEXT:  %48 = CreateFunctionInst (:object) %19: undefined, empty: any, %far(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %48: object, %18: object, "far": string
// CHECK-NEXT:  %50 = CreateFunctionInst (:object) %19: undefined, empty: any, %loopFar(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %50: object, %18: object, "loopFar": string
// CHECK-NEXT:  %52 = CreateFunctionInst (:object) %19: undefined, empty: any, %viaCall(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %52: object, %18: object, "viaCall": string
// CHECK-NEXT:  %54 = CreateFunctionInst (:object) %19: undefined, empty: any, %callOnArguments(): functionCode
// CHECK-NEXT:        StorePropertyLooseInst %54: object, %18: object, "callOnArguments": string
// CHECK-NEXT:        ReturnInst %19: undefined
// CHECK-NEXT:function_end

// CHECK:function two(f: any, g: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %4 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %5 = LoadPropertyInst (:any) %4: any, "apply": string
// CHECK-NEXT:       BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %5: any, %BB7, %BB6
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %7 = PhiInst (:any) %14: any, %BB3, %12: any, %BB2
// CHECK-NEXT:       ReturnInst %7: any
// CHECK-NEXT:%BB2:
// CHECK-NEXT:       LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %10 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %11 = UnionNarrowTrustedInst (:object) %10: undefined|object
// CHECK-NEXT:  %12 = HBCCallNInst (:any) %18: any, empty: any, false: boolean, empty: any, undefined: undefined, %17: any, %3: object, %11: object
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %14 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %17: any, %3: object
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:%BB4:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %18: any, %BB3, %BB2
// CHECK-NEXT:%BB5:
// CHECK-NEXT:  %17 = LoadParamInst (:any) %g: any
// CHECK-NEXT:  %18 = LoadPropertyInst (:any) %17: any, "apply": string
// CHECK-NEXT:  %19 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:        CondBranchInst %19: undefined|object, %BB2, %BB4
// CHECK-NEXT:%BB6:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %22 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %23 = UnionNarrowTrustedInst (:object) %22: undefined|object
// CHECK-NEXT:  %24 = HBCCallNInst (:any) %5: any, empty: any, false: boolean, empty: any, undefined: undefined, %4: any, %3: object, %23: object
// CHECK-NEXT:        BranchInst %BB5
// CHECK-NEXT:%BB7:
// CHECK-NEXT:  %26 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %4: any, %3: object
// CHECK-NEXT:        BranchInst %BB5
// CHECK-NEXT:function_end

// CHECK:function loop(fs: any): undefined
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %4 = LoadParamInst (:any) %fs: any
// CHECK-NEXT:  %5 = LoadPropertyInst (:any) %4: any, "length": string
// CHECK-NEXT:  %6 = LIRLoadConstInst (:number) 0: number
// CHECK-NEXT:  %7 = BinaryLessThanInst (:boolean) %6: number, %5: any
// CHECK-NEXT:  %8 = LIRLoadConstInst (:number) 1: number
// CHECK-NEXT:       CondBranchInst %7: boolean, %BB1, %BB2
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %10 = PhiInst (:number) %6: number, %BB0, %16: number, %BB3
// CHECK-NEXT:  %11 = LoadPropertyInst (:any) %4: any, %10: number
// CHECK-NEXT:  %12 = LoadPropertyInst (:any) %11: any, "apply": string
// CHECK-NEXT:  %13 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:        CondBranchInst %13: undefined|object, %BB4, %BB6
// CHECK-NEXT:%BB2:
// CHECK-NEXT:        ReturnInst %1: undefined
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %16 = FAddInst (:number) %10: number, %8: number
// CHECK-NEXT:  %17 = LoadPropertyInst (:any) %4: any, "length": string
// CHECK-NEXT:        CmpBrLessThanInst %16: number, %17: any, %BB1, %BB2
// CHECK-NEXT:%BB4:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %20 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %21 = UnionNarrowTrustedInst (:object) %20: undefined|object
// CHECK-NEXT:  %22 = HBCCallNInst (:any) %12: any, empty: any, false: boolean, empty: any, undefined: undefined, %11: any, %3: object, %21: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:%BB5:
// CHECK-NEXT:  %24 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %11: any, %3: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:%BB6:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %12: any, %BB5, %BB4
// CHECK-NEXT:function_end

// CHECK:function afterLength(f: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %4 = LIRGetArgumentsLengthInst (:any) %3: undefined|object
// CHECK-NEXT:  %5 = LIRLoadConstInst (:number) 1: number
// CHECK-NEXT:       CmpBrGreaterThanInst %4: any, %5: number, %BB1, %BB2
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %7 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %8 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %9 = LoadPropertyInst (:any) %8: any, "apply": string
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %9: any, %BB5, %BB4
// CHECK-NEXT:%BB2:
// CHECK-NEXT:  %11 = LIRLoadConstInst (:number) -1: number
// CHECK-NEXT:        ReturnInst %11: number
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %13 = PhiInst (:any) %20: any, %BB5, %18: any, %BB4
// CHECK-NEXT:        ReturnInst %13: any
// CHECK-NEXT:%BB4:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %16 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %17 = UnionNarrowTrustedInst (:object) %16: undefined|object
// CHECK-NEXT:  %18 = HBCCallNInst (:any) %9: any, empty: any, false: boolean, empty: any, undefined: undefined, %8: any, %7: object, %17: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:%BB5:
// CHECK-NEXT:  %20 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %8: any, %7: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:function_end

// CHECK:function afterIndex(f: any): string|number|bigint
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %4 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %5 = LIRLoadConstInst (:number) 1: number
// CHECK-NEXT:  %6 = LIRGetArgumentsPropByValLooseInst (:any) %5: number, %0: undefined|object
// CHECK-NEXT:  %7 = LoadPropertyInst (:any) %4: any, "apply": string
// CHECK-NEXT:  %8 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:       CondBranchInst %8: undefined|object, %BB2, %BB4
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %10 = PhiInst (:any) %18: any, %BB3, %16: any, %BB2
// CHECK-NEXT:  %11 = BinaryAddInst (:string|number|bigint) %10: any, %6: any
// CHECK-NEXT:        ReturnInst %11: string|number|bigint
// CHECK-NEXT:%BB2:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %14 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %15 = UnionNarrowTrustedInst (:object) %14: undefined|object
// CHECK-NEXT:  %16 = HBCCallNInst (:any) %7: any, empty: any, false: boolean, empty: any, undefined: undefined, %4: any, %3: object, %15: object
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %18 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %4: any, %3: object
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:%BB4:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %7: any, %BB3, %BB2
// CHECK-NEXT:function_end

// CHECK:function afterPhi(f: any, c: any, o: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LoadParamInst (:any) %c: any
// CHECK-NEXT:       CondBranchInst %3: any, %BB7, %BB1
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %5 = LoadParamInst (:any) %o: any
// CHECK-NEXT:       BranchInst %BB2
// CHECK-NEXT:%BB2:
// CHECK-NEXT:  %7 = PhiInst (:any) %5: any, %BB1, %28: object, %BB7
// CHECK-NEXT:  %8 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %9 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %10 = LIRLoadConstInst (:number) 0: number
// CHECK-NEXT:  %11 = LIRLoadConstInst (:number) 42: number
// CHECK-NEXT:        StorePropertyLooseInst %11: number, %7: any, %10: number
// CHECK-NEXT:  %13 = LoadPropertyInst (:any) %9: any, "apply": string
// CHECK-NEXT:  %14 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:        CondBranchInst %14: undefined|object, %BB4, %BB6
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %16 = PhiInst (:any) %23: any, %BB5, %21: any, %BB4
// CHECK-NEXT:        ReturnInst %16: any
// CHECK-NEXT:%BB4:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %19 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %20 = UnionNarrowTrustedInst (:object) %19: undefined|object
// CHECK-NEXT:  %21 = HBCCallNInst (:any) %13: any, empty: any, false: boolean, empty: any, undefined: undefined, %9: any, %8: object, %20: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:%BB5:
// CHECK-NEXT:  %23 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %9: any, %8: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:%BB6:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %13: any, %BB5, %BB4
// CHECK-NEXT:%BB7:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %27 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %28 = UnionNarrowTrustedInst (:object) %27: undefined|object
// CHECK-NEXT:        BranchInst %BB2
// CHECK-NEXT:function_end

// CHECK:function thenTry(f: any, g: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %4 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %5 = LoadPropertyInst (:any) %4: any, "apply": string
// CHECK-NEXT:  %6 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:       CondBranchInst %6: undefined|object, %BB5, %BB7
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %8 = CatchInst (:any)
// CHECK-NEXT:  %9 = LIRLoadConstInst (:number) 100: number
// CHECK-NEXT:  %10 = BinaryAddInst (:string|number) %17: any, %9: number
// CHECK-NEXT:        BranchInst %BB2
// CHECK-NEXT:%BB2:
// CHECK-NEXT:  %12 = PhiInst (:any) %17: any, %BB3, %10: string|number, %BB1
// CHECK-NEXT:        ReturnInst %12: any
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %14 = LoadParamInst (:any) %g: any
// CHECK-NEXT:  %15 = HBCCallNInst (:any) %14: any, empty: any, false: boolean, empty: any, undefined: undefined, %1: undefined
// CHECK-NEXT:        TryEndInst %BB1, %BB2
// CHECK-NEXT:%BB4:
// CHECK-NEXT:  %17 = PhiInst (:any) %24: any, %BB6, %22: any, %BB5
// CHECK-NEXT:        TryStartInst %BB1, %BB3
// CHECK-NEXT:%BB5:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %20 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %21 = UnionNarrowTrustedInst (:object) %20: undefined|object
// CHECK-NEXT:  %22 = HBCCallNInst (:any) %5: any, empty: any, false: boolean, empty: any, undefined: undefined, %4: any, %3: object, %21: object
// CHECK-NEXT:        BranchInst %BB4
// CHECK-NEXT:%BB6:
// CHECK-NEXT:  %24 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %4: any, %3: object
// CHECK-NEXT:        BranchInst %BB4
// CHECK-NEXT:%BB7:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %5: any, %BB6, %BB5
// CHECK-NEXT:function_end

// CHECK:function tryLoop(f: any, g: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %4 = LoadParamInst (:any) %f: any
// CHECK-NEXT:       TryStartInst %BB1, %BB2
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %6 = CatchInst (:any)
// CHECK-NEXT:  %7 = LoadParamInst (:any) %g: any
// CHECK-NEXT:  %8 = LoadPropertyInst (:any) %7: any, "apply": string
// CHECK-NEXT:  %9 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:        CondBranchInst %9: undefined|object, %BB4, %BB6
// CHECK-NEXT:%BB2:
// CHECK-NEXT:  %11 = LoadPropertyInst (:any) %4: any, "apply": string
// CHECK-NEXT:  %12 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:        CondBranchInst %12: undefined|object, %BB8, %BB10
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %14 = PhiInst (:any) %21: any, %BB5, %19: any, %BB4
// CHECK-NEXT:        ReturnInst %14: any
// CHECK-NEXT:%BB4:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %17 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %18 = UnionNarrowTrustedInst (:object) %17: undefined|object
// CHECK-NEXT:  %19 = HBCCallNInst (:any) %8: any, empty: any, false: boolean, empty: any, undefined: undefined, %7: any, %3: object, %18: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:%BB5:
// CHECK-NEXT:  %21 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %7: any, %3: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:%BB6:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %8: any, %BB5, %BB4
// CHECK-NEXT:%BB7:
// CHECK-NEXT:        BranchInst %BB2
// CHECK-NEXT:%BB8:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %26 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %27 = UnionNarrowTrustedInst (:object) %26: undefined|object
// CHECK-NEXT:  %28 = HBCCallNInst (:any) %11: any, empty: any, false: boolean, empty: any, undefined: undefined, %4: any, %3: object, %27: object
// CHECK-NEXT:        BranchInst %BB7
// CHECK-NEXT:%BB9:
// CHECK-NEXT:  %30 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %4: any, %3: object
// CHECK-NEXT:        BranchInst %BB7
// CHECK-NEXT:%BB10:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %11: any, %BB9, %BB8
// CHECK-NEXT:function_end

// CHECK:function bothArms(f: any, g: any, h: any, c: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:       LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %4 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %5 = LoadParamInst (:any) %c: any
// CHECK-NEXT:       CondBranchInst %5: any, %BB1, %BB2
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %7 = LoadParamInst (:any) %g: any
// CHECK-NEXT:  %8 = UnionNarrowTrustedInst (:object) %4: undefined|object
// CHECK-NEXT:  %9 = HBCCallNInst (:any) %7: any, empty: any, false: boolean, empty: any, undefined: undefined, %1: undefined, %8: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:%BB2:
// CHECK-NEXT:  %11 = LoadParamInst (:any) %h: any
// CHECK-NEXT:  %12 = UnionNarrowTrustedInst (:object) %4: undefined|object
// CHECK-NEXT:  %13 = HBCCallNInst (:any) %11: any, empty: any, false: boolean, empty: any, undefined: undefined, %1: undefined, %12: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %15 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %16 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %17 = LoadPropertyInst (:any) %16: any, "apply": string
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %19 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %20 = UnionNarrowTrustedInst (:object) %19: undefined|object
// CHECK-NEXT:  %21 = HBCCallNInst (:any) %17: any, empty: any, false: boolean, empty: any, undefined: undefined, %16: any, %15: object, %20: object
// CHECK-NEXT:        ReturnInst %21: any
// CHECK-NEXT:function_end

// CHECK:function oneArm(f: any, g: any, c: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LoadParamInst (:any) %c: any
// CHECK-NEXT:       CondBranchInst %3: any, %BB1, %BB2
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %5 = LoadParamInst (:any) %g: any
// CHECK-NEXT:       LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %7 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %8 = UnionNarrowTrustedInst (:object) %7: undefined|object
// CHECK-NEXT:  %9 = HBCCallNInst (:any) %5: any, empty: any, false: boolean, empty: any, undefined: undefined, %1: undefined, %8: object
// CHECK-NEXT:        BranchInst %BB2
// CHECK-NEXT:%BB2:
// CHECK-NEXT:  %11 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %12 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %13 = LoadPropertyInst (:any) %12: any, "apply": string
// CHECK-NEXT:  %14 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:        CondBranchInst %14: undefined|object, %BB4, %BB6
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %16 = PhiInst (:any) %23: any, %BB5, %21: any, %BB4
// CHECK-NEXT:        ReturnInst %16: any
// CHECK-NEXT:%BB4:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %19 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %20 = UnionNarrowTrustedInst (:object) %19: undefined|object
// CHECK-NEXT:  %21 = HBCCallNInst (:any) %13: any, empty: any, false: boolean, empty: any, undefined: undefined, %12: any, %11: object, %20: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:%BB5:
// CHECK-NEXT:  %23 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %12: any, %11: object
// CHECK-NEXT:        BranchInst %BB3
// CHECK-NEXT:%BB6:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %13: any, %BB5, %BB4
// CHECK-NEXT:function_end

// CHECK:function ctor(f: any): object
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %4 = LoadPropertyInst (:any) %3: any, "apply": string
// CHECK-NEXT:  %5 = CreateThisInst (:undefined|object) %4: any, %4: any, empty: any
// CHECK-NEXT:       LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %7 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %8 = UnionNarrowTrustedInst (:object) %7: undefined|object
// CHECK-NEXT:  %9 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %10 = CallInst (:any) %4: any, empty: any, false: boolean, empty: any, %4: any, %5: undefined|object, %9: object, %8: object
// CHECK-NEXT:  %11 = GetConstructedObjectInst (:object) %5: undefined|object, %10: any
// CHECK-NEXT:        ReturnInst %11: object
// CHECK-NEXT:function_end

// CHECK:function asThis(f: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %4 = LoadPropertyInst (:any) %3: any, "apply": string
// CHECK-NEXT:       LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %6 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %7 = UnionNarrowTrustedInst (:object) %6: undefined|object
// CHECK-NEXT:  %8 = HBCCallNInst (:any) %4: any, empty: any, false: boolean, empty: any, undefined: undefined, %3: any, %7: object, %7: object
// CHECK-NEXT:       ReturnInst %8: any
// CHECK-NEXT:function_end

// CHECK:function notApply(f: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %4 = LoadPropertyInst (:any) %3: any, "bind": string
// CHECK-NEXT:       LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %6 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %7 = UnionNarrowTrustedInst (:object) %6: undefined|object
// CHECK-NEXT:  %8 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %9 = HBCCallNInst (:any) %4: any, empty: any, false: boolean, empty: any, undefined: undefined, %3: any, %8: object, %7: object
// CHECK-NEXT:        ReturnInst %9: any
// CHECK-NEXT:function_end

// CHECK:function extra(f: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %4 = LoadPropertyInst (:any) %3: any, "apply": string
// CHECK-NEXT:       LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %6 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %7 = LIRLoadConstInst (:number) 1: number
// CHECK-NEXT:  %8 = UnionNarrowTrustedInst (:object) %6: undefined|object
// CHECK-NEXT:  %9 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %10 = HBCCallNInst (:any) %4: any, empty: any, false: boolean, empty: any, undefined: undefined, %3: any, %9: object, %8: object, %7: number
// CHECK-NEXT:        ReturnInst %10: any
// CHECK-NEXT:function_end

// CHECK:function asReceiver(f: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %4 = LoadPropertyInst (:any) %3: any, "apply": string
// CHECK-NEXT:       LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %6 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %7 = UnionNarrowTrustedInst (:object) %6: undefined|object
// CHECK-NEXT:  %8 = AllocArrayInst (:object) 0: number
// CHECK-NEXT:  %9 = HBCCallNInst (:any) %4: any, empty: any, false: boolean, empty: any, undefined: undefined, %3: any, %7: object, %8: object
// CHECK-NEXT:        ReturnInst %9: any
// CHECK-NEXT:function_end

// CHECK:function far(f: any, g: any, c: any, d: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LoadParamInst (:any) %g: any
// CHECK-NEXT:  %4 = LoadParamInst (:any) %c: any
// CHECK-NEXT:       CondBranchInst %4: any, %BB1, %BB2
// CHECK-NEXT:%BB1:
// CHECK-NEXT:       LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %7 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %8 = UnionNarrowTrustedInst (:object) %7: undefined|object
// CHECK-NEXT:  %9 = HBCCallNInst (:any) %3: any, empty: any, false: boolean, empty: any, undefined: undefined, %1: undefined, %8: object
// CHECK-NEXT:        BranchInst %BB2
// CHECK-NEXT:%BB2:
// CHECK-NEXT:  %11 = LoadParamInst (:any) %d: any
// CHECK-NEXT:        CondBranchInst %11: any, %BB3, %BB4
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %13 = AllocArrayInst (:object) 0: number
// CHECK-NEXT:  %14 = HBCCallNInst (:any) %3: any, empty: any, false: boolean, empty: any, undefined: undefined, %1: undefined, %13: object
// CHECK-NEXT:        BranchInst %BB4
// CHECK-NEXT:%BB4:
// CHECK-NEXT:  %16 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %17 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %18 = LoadPropertyInst (:any) %17: any, "apply": string
// CHECK-NEXT:  %19 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:        CondBranchInst %19: undefined|object, %BB6, %BB8
// CHECK-NEXT:%BB5:
// CHECK-NEXT:  %21 = PhiInst (:any) %28: any, %BB7, %26: any, %BB6
// CHECK-NEXT:        ReturnInst %21: any
// CHECK-NEXT:%BB6:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %24 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %25 = UnionNarrowTrustedInst (:object) %24: undefined|object
// CHECK-NEXT:  %26 = HBCCallNInst (:any) %18: any, empty: any, false: boolean, empty: any, undefined: undefined, %17: any, %16: object, %25: object
// CHECK-NEXT:        BranchInst %BB5
// CHECK-NEXT:%BB7:
// CHECK-NEXT:  %28 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %17: any, %16: object
// CHECK-NEXT:        BranchInst %BB5
// CHECK-NEXT:%BB8:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %18: any, %BB7, %BB6
// CHECK-NEXT:function_end

// CHECK:function loopFar(fs: any, c: any): undefined
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %4 = LoadParamInst (:any) %fs: any
// CHECK-NEXT:  %5 = LoadParamInst (:any) %c: any
// CHECK-NEXT:  %6 = LoadPropertyInst (:any) %4: any, "length": string
// CHECK-NEXT:  %7 = LIRLoadConstInst (:number) 0: number
// CHECK-NEXT:  %8 = BinaryLessThanInst (:boolean) %7: number, %6: any
// CHECK-NEXT:  %9 = LIRLoadConstInst (:number) 1: number
// CHECK-NEXT:        CondBranchInst %8: boolean, %BB1, %BB2
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %11 = PhiInst (:number) %7: number, %BB0, %21: number, %BB5
// CHECK-NEXT:  %12 = PhiInst (:any) %5: any, %BB0, %16: any, %BB5
// CHECK-NEXT:        CondBranchInst %12: any, %BB3, %BB4
// CHECK-NEXT:%BB2:
// CHECK-NEXT:        ReturnInst %1: undefined
// CHECK-NEXT:%BB3:
// CHECK-NEXT:        BranchInst %BB4
// CHECK-NEXT:%BB4:
// CHECK-NEXT:  %16 = PhiInst (:any) %7: number, %BB3, %12: any, %BB1
// CHECK-NEXT:  %17 = LoadPropertyInst (:any) %4: any, %11: number
// CHECK-NEXT:  %18 = LoadPropertyInst (:any) %17: any, "apply": string
// CHECK-NEXT:  %19 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:        CondBranchInst %19: undefined|object, %BB6, %BB8
// CHECK-NEXT:%BB5:
// CHECK-NEXT:  %21 = FAddInst (:number) %11: number, %9: number
// CHECK-NEXT:  %22 = LoadPropertyInst (:any) %4: any, "length": string
// CHECK-NEXT:        CmpBrLessThanInst %21: number, %22: any, %BB1, %BB2
// CHECK-NEXT:%BB6:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %25 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %26 = UnionNarrowTrustedInst (:object) %25: undefined|object
// CHECK-NEXT:  %27 = HBCCallNInst (:any) %18: any, empty: any, false: boolean, empty: any, undefined: undefined, %17: any, %3: object, %26: object
// CHECK-NEXT:        BranchInst %BB5
// CHECK-NEXT:%BB7:
// CHECK-NEXT:  %29 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %17: any, %3: object
// CHECK-NEXT:        BranchInst %BB5
// CHECK-NEXT:%BB8:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %18: any, %BB7, %BB6
// CHECK-NEXT:function_end

// CHECK:function viaCall(holder: any, target: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %4 = LoadParamInst (:any) %target: any
// CHECK-NEXT:  %5 = LoadParamInst (:any) %holder: any
// CHECK-NEXT:  %6 = LoadPropertyInst (:any) %5: any, "apply": string
// CHECK-NEXT:  %7 = LoadPropertyInst (:any) %6: any, "call": string
// CHECK-NEXT:       BranchIfBuiltinInst [HermesBuiltin.functionPrototypeCall]: number, %7: any, %BB2, %BB3
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %9 = PhiInst (:any) %17: any, %BB4, %15: any, %BB3
// CHECK-NEXT:        ReturnInst %9: any
// CHECK-NEXT:%BB2:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %6: any, %BB6, %BB5
// CHECK-NEXT:%BB3:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %13 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %14 = UnionNarrowTrustedInst (:object) %13: undefined|object
// CHECK-NEXT:  %15 = HBCCallNInst (:any) %7: any, empty: any, false: boolean, empty: any, undefined: undefined, %6: any, %4: any, %3: object, %14: object
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:%BB4:
// CHECK-NEXT:  %17 = PhiInst (:any) %24: any, %BB6, %22: any, %BB5
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:%BB5:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %20 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %21 = UnionNarrowTrustedInst (:object) %20: undefined|object
// CHECK-NEXT:  %22 = HBCCallNInst (:any) %6: any, empty: any, false: boolean, empty: any, undefined: undefined, %4: any, %3: object, %21: object
// CHECK-NEXT:        BranchInst %BB4
// CHECK-NEXT:%BB6:
// CHECK-NEXT:  %24 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %4: any, %3: object
// CHECK-NEXT:        BranchInst %BB4
// CHECK-NEXT:function_end

// CHECK:function callOnArguments(h: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %4 = LoadParamInst (:any) %h: any
// CHECK-NEXT:  %5 = LoadPropertyInst (:any) %4: any, "apply": string
// CHECK-NEXT:  %6 = LoadPropertyInst (:any) %5: any, "call": string
// CHECK-NEXT:       BranchIfBuiltinInst [HermesBuiltin.functionPrototypeCall]: number, %6: any, %BB2, %BB3
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %8 = PhiInst (:any) %13: any, %BB2, %18: any, %BB3
// CHECK-NEXT:       ReturnInst %8: any
// CHECK-NEXT:%BB2:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %11 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %12 = UnionNarrowTrustedInst (:object) %11: undefined|object
// CHECK-NEXT:  %13 = HBCCallNInst (:any) %5: any, empty: any, false: boolean, empty: any, undefined: undefined, %12: object, %3: object, %12: object
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:%BB3:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %16 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %17 = UnionNarrowTrustedInst (:object) %16: undefined|object
// CHECK-NEXT:  %18 = HBCCallNInst (:any) %6: any, empty: any, false: boolean, empty: any, undefined: undefined, %5: any, %17: object, %3: object, %17: object
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:function_end
