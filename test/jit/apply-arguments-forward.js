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
