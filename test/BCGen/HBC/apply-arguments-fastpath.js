/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// RUN: %hermesc -O -target=HBC -verify-ir -dump-lir %s | %FileCheckOrRegen --match-full-lines %s

function foo(f) {
  f.apply(this, arguments);
}

// Auto-generated content below. Please do not modify manually.

// CHECK:function global(): undefined
// CHECK-NEXT:%BB0:
// CHECK-NEXT:       DeclareGlobalVarInst "foo": string
// CHECK-NEXT:  %1 = LIRGetGlobalObjectInst (:object)
// CHECK-NEXT:  %2 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:  %3 = CreateFunctionInst (:object) %2: undefined, empty: any, %foo(): functionCode
// CHECK-NEXT:       StorePropertyLooseInst %3: object, %1: object, "foo": string
// CHECK-NEXT:       ReturnInst %2: undefined
// CHECK-NEXT:function_end

// CHECK:function foo(f: any): undefined
// CHECK-NEXT:%BB0:
// CHECK-NEXT:  %0 = AllocStackInst (:undefined|object) $arguments: any
// CHECK-NEXT:  %1 = LIRLoadConstInst (:undefined) undefined: undefined
// CHECK-NEXT:       StoreStackInst %1: undefined, %0: undefined|object
// CHECK-NEXT:  %3 = LIRGetThisNSInst (:object)
// CHECK-NEXT:  %4 = LoadParamInst (:any) %f: any
// CHECK-NEXT:  %5 = LoadPropertyInst (:any) %4: any, "apply": string
// CHECK-NEXT:       BranchIfBuiltinInst [HermesBuiltin.functionPrototypeApply]: number, %5: any, %BB3, %BB2
// CHECK-NEXT:%BB1:
// CHECK-NEXT:       ReturnInst %1: undefined
// CHECK-NEXT:%BB2:
// CHECK-NEXT:       LIRReifyArgumentsLooseInst %0: undefined|object
// CHECK-NEXT:  %9 = LoadStackInst (:undefined|object) %0: undefined|object
// CHECK-NEXT:  %10 = UnionNarrowTrustedInst (:object) %9: undefined|object
// CHECK-NEXT:  %11 = HBCCallNInst (:any) %5: any, empty: any, false: boolean, empty: any, undefined: undefined, %4: any, %3: object, %10: object
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:%BB3:
// CHECK-NEXT:  %13 = CallBuiltinInst (:any) [HermesBuiltin.applyArguments]: number, empty: any, false: boolean, empty: any, undefined: undefined, undefined: undefined, %4: any, %3: object
// CHECK-NEXT:        BranchInst %BB1
// CHECK-NEXT:function_end
