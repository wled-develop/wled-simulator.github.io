import { describe, expect, it } from 'vitest';
import { esp32Floats } from '../../engine/esp32-floats.mjs';

describe('ESP32 float conversion in the compiler IR', () => {
  it('replaces every conversion up to 32 bit and cuts to the target size afterwards', () => {
    const { ir, count } = esp32Floats('  %5 = fptoui float %4 to i8\n  %conv = fptosi double %x to i32\n  %l = fptoui float %y to i64');
    expect(count).toBe(2);
    expect(ir).toContain('%sim.conv.1 = call i32 @sim_ftoui_f32(float %4)\n  %5 = trunc i32 %sim.conv.1 to i8');
    expect(ir).toContain('%conv = call i32 @sim_ftoi_f64(double %x)');
    expect(ir).toContain('%l = fptoui float %y to i64');
  });
  it('stops at a form it does not know', () => {
    expect(() => esp32Floats('  %5 = fptoui <4 x float> %4 to <4 x i8>')).toThrow();
  });
});
