/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// RUN: %hermesc -O -target=HBC -verify-ir -dump-lir %s | %FileCheckOrRegen --match-full-lines %s

function foo(f) {
  // Must avoid the applyArguments optimization here.
  arguments[0] = 12;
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
// CHECK-NEXT:  %14 = HBCCallNInst (:any) %10: any, empty: any, false: boolean, empty: any, undefined: undefined, %3: any, %13: object, %12: object
// CHECK-NEXT:        ReturnInst %1: undefined
// CHECK-NEXT:function_end
