// WLED relies on what the ESP32 does when a float does not fit into an integer (undefined in C++, so
// WebAssembly gives other results and e.g. Freqmap or Drift Rose looked different). The sources stay
// untouched; the conversion is defined in the compiler's intermediate code (LLVM IR) before it is
// optimised. Semantics of the Xtensa instructions trunc.s/utrunc.s (see QEMU target/xtensa/fpu_helper.c):
// convert to 32 bit, negative numbers always signed, saturate at the limits, then cut to the target size.

const HELPERS = ['float', 'double']
  .map((t) => {
    const f = t === 'float' ? 'f32' : 'f64';
    return `
declare i32 @llvm.fptosi.sat.i32.${f}(${t})
declare i32 @llvm.fptoui.sat.i32.${f}(${t})
define internal i32 @sim_ftoi_${f}(${t} %v) alwaysinline {
  %nan = fcmp uno ${t} %v, 0.0
  %s = call i32 @llvm.fptosi.sat.i32.${f}(${t} %v)
  %r = select i1 %nan, i32 2147483647, i32 %s
  ret i32 %r
}
define internal i32 @sim_ftoui_${f}(${t} %v) alwaysinline {
  %nan = fcmp uno ${t} %v, 0.0
  %neg = fcmp olt ${t} %v, 0.0
  %s = call i32 @llvm.fptosi.sat.i32.${f}(${t} %v)
  %u = call i32 @llvm.fptoui.sat.i32.${f}(${t} %v)
  %p = select i1 %neg, i32 %s, i32 %u
  %r = select i1 %nan, i32 -1, i32 %p
  ret i32 %r
}
`;
  })
  .join('');

const CONVERSION = /^(\s*)(%\S+) = fpto(ui|si) (float|double) (\S+) to (i8|i16|i32)\s*$/;

/** @returns {{ ir: string, count: number }} */
export function esp32Floats(ir) {
  let count = 0;
  const lines = ir.split(/\r?\n/).map((l) => {
    const m = CONVERSION.exec(l);
    if (!m) {
      // 64 bit integers are converted in software on the ESP32 as well and are not covered here
      if (/ = fpto(ui|si) /.test(l) && !/ to i64\s*$/.test(l)) throw new Error(`Unbekannte Umwandlung: ${l.trim()}`);
      return l;
    }
    count++;
    const [, indent, target, sign, type, value, size] = m;
    const call = `call i32 @sim_fto${sign === 'ui' ? 'ui' : 'i'}_${type === 'float' ? 'f32' : 'f64'}(${type} ${value})`;
    if (size === 'i32') return `${indent}${target} = ${call}`;
    const temp = `%sim.conv.${count}`;
    return `${indent}${temp} = ${call}\n${indent}${target} = trunc i32 ${temp} to ${size}`;
  });
  if (!count) return { ir, count };
  // helpers go before the attribute groups/metadata at the end; the declarations may already exist
  const extra = HELPERS.split('\n')
    .filter((l) => !(l.startsWith('declare') && ir.includes(l.slice(8))))
    .join('\n');
  return { ir: lines.join('\n') + extra, count };
}
