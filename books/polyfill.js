/* small stand-ins for very new browser features that PDF.js uses (needed on older iPhones) */
for (const C of [Map, WeakMap]) {
  C.prototype.getOrInsertComputed ??= function (k, f) { if (!this.has(k)) this.set(k, f(k)); return this.get(k); };
  C.prototype.getOrInsert ??= function (k, v) { if (!this.has(k)) this.set(k, v); return this.get(k); };
}
Promise.try ??= (f, ...a) => new Promise((ok) => ok(f(...a)));
Promise.withResolvers ??= () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
Uint8Array.prototype.toHex ??= function () { return Array.from(this, (b) => b.toString(16).padStart(2, '0')).join(''); };
