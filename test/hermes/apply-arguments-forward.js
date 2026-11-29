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
