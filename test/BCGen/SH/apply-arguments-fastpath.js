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

// Auto-generated content below. Please do not modify manually.

// CHECK:function global(): undefined
// CHECK-NEXT:%BB0:
// CHECK-NEXT:       DeclareGlobalVarInst "two": string
// CHECK-NEXT:       DeclareGlobalVarInst "stored": string
// CHECK-NEXT:  %2 = LIRGetGlobalObjectInst (:object)
// CHECK-NEXT:  %3 = CreateFunctionInst (:object) empty: any, empty: any, %two(): functionCode
// CHECK-NEXT:       StorePropertyLooseInst %3: object, %2: object, "two": string
// CHECK-NEXT:  %5 = CreateFunctionInst (:object) empty: any, empty: any, %stored(): functionCode
// CHECK-NEXT:       StorePropertyLooseInst %5: object, %2: object, "stored": string
// CHECK-NEXT:  %7 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       ReturnInst %7: undefined
// CHECK-NEXT:function_end

// CHECK:function two(f: any, g: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %4 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %5 = LoadPropertyInst (:any) %4: any, "apply": string
// CHECK-NEXT:       BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %5: any, %BB3, %BB2
// CHECK-NEXT:%BB1:
// CHECK-NEXT:  %7 = LoadParamInst (:any) %g: any
// CHECK-NEXT:  %8 = LoadPropertyInst (:any) %7: any, "apply": string
// CHECK-NEXT:  %9 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:        CondBranchInst %9: undefined|object, %BB5, %BB7
// CHECK-NEXT:%BB2:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %12 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %13 = UnionNarrowTrustedInst (:object) %12: undefined|object
// CHECK-NEXT:  %14 = CallInst (:any) %5: any, empty: any, false: boolean, empty: any, %1: undefined, %4: any, %3: object, %13: object
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %16 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %4: any, %3: object
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:%BB4:
// CHECK-NEXT:  %18 = PhiInst (:any) %25: any, %BB6, %23: any, %BB5
// CHECK-NEXT:        ReturnInst %18: any
// CHECK-NEXT:%BB5:
// CHECK-NEXT:        LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %21 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %22 = UnionNarrowTrustedInst (:object) %21: undefined|object
// CHECK-NEXT:  %23 = CallInst (:any) %8: any, empty: any, false: boolean, empty: any, %1: undefined, %7: any, %3: object, %22: object
// CHECK-NEXT:        BranchInst %BB4
// CHECK-NEXT:%BB6:
// CHECK-NEXT:  %25 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %7: any, %3: object
// CHECK-NEXT:        BranchInst %BB4
// CHECK-NEXT:%BB7:
// CHECK-NEXT:        BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %8: any, %BB6, %BB5
// CHECK-NEXT:function_end

// CHECK:function stored(f: any): any
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LoadParamInst (:any) %f: any
// CHECK-NEXT:       LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %5 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %6 = LIRLoadConstInst (:number) 0: number
// CHECK-NEXT:  %7 = LIRLoadConstInst (:number) 12: number
// CHECK-NEXT:  %8 = UnionNarrowTrustedInst (:object) %5: undefined|object
// CHECK-NEXT:       StorePropertyLooseInst %7: number, %8: object, %6: number
// CHECK-NEXT:  %10 = LoadPropertyInst (:any) %3: any, "apply": string
// CHECK-NEXT:  %11 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %12 = UnionNarrowTrustedInst (:object) %11: undefined|object
// CHECK-NEXT:  %13 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %14 = CallInst (:any) %10: any, empty: any, false: boolean, empty: any, %1: undefined, %3: any, %13: object, %12: object
// CHECK-NEXT:        ReturnInst %14: any
// CHECK-NEXT:function_end
