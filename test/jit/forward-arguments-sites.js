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
