// Save storage: localStorage when available, else memory (e.g. inside sandboxed frames).
const mem = {};
let ls = null;
try { localStorage.setItem('__v', '1'); localStorage.removeItem('__v'); ls = localStorage; } catch (e) { ls = null; }
export const store = {
  persistent: !!ls,
  get(k) { try { return ls ? ls.getItem(k) : mem[k] ?? null; } catch (e) { return mem[k] ?? null; } },
  set(k, v) { try { if (ls) ls.setItem(k, v); else mem[k] = v; return true; } catch (e) { mem[k] = v; return false; } },
  del(k) { try { if (ls) ls.removeItem(k); } catch (e) { /* ignore */ } delete mem[k]; },
};
