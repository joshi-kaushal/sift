// Silent MPEG-1 Layer III frames at 128 kbps and 44.1 kHz.
export function silentMp3() {
  const frame = Buffer.alloc(417)
  frame.writeUInt32BE(0xfffb90c4)
  return Buffer.concat(Array(12).fill(frame))
}
