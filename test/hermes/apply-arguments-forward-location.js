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
