import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  Flags,
  FragmentAssembler,
  MessageType,
  decodePacket,
  encodePacket,
  fragmentPacket,
  fromHex,
  pad,
  signingBytes,
  toHex,
  unpad,
  type Packet,
} from "../src/index.ts";

const sender = fromHex("1122334455667788");
const recipient = fromHex("a1b2c3d4e5f60708");

function basePacket(overrides: Partial<Packet> = {}): Packet {
  return {
    version: 1,
    type: MessageType.message,
    ttl: 7,
    timestamp: 0x0102030405060708n,
    senderID: sender,
    payload: new TextEncoder().encode("hi"),
    ...overrides,
  };
}

describe("encodePacket", () => {
  it("matches the BitChat v1 wire layout byte for byte", () => {
    const bytes = encodePacket(basePacket(), { padding: false })!;
    assert.equal(
      toHex(bytes),
      "01" + "02" + "07" + "0102030405060708" + "00" + "0002" + "1122334455667788" + "6869",
    );
  });

  it("writes recipient and signature flags and fields", () => {
    const signature = new Uint8Array(64).fill(0xab);
    const bytes = encodePacket(basePacket({ recipientID: recipient, signature }), { padding: false })!;
    assert.equal(bytes[11], Flags.hasRecipient | Flags.hasSignature);
    assert.equal(toHex(bytes.subarray(22, 30)), toHex(recipient));
    assert.equal(bytes.length, 14 + 8 + 8 + 2 + 64);
  });

  it("uses a 4-byte length and a route for v2", () => {
    const route = [fromHex("0102030405060708"), fromHex("aabb")];
    const bytes = encodePacket(basePacket({ version: 2, route }), { padding: false })!;
    assert.equal(bytes[11], Flags.hasRoute);
    assert.equal(toHex(bytes.subarray(12, 16)), "00000002");
    // Route count, then hops truncated or zero-padded to 8 bytes.
    assert.equal(toHex(bytes.subarray(24, 41)), "02" + "0102030405060708" + "aabb000000000000");
  });

  it("ignores the route for v1", () => {
    const bytes = encodePacket(basePacket({ route: [sender] }), { padding: false })!;
    assert.equal(bytes[11]! & Flags.hasRoute, 0);
  });

  it("pads to the BitChat block sizes", () => {
    assert.equal(encodePacket(basePacket())!.length, 256);
    assert.equal(encodePacket(basePacket({ payload: new Uint8Array(300).map((_, i) => i) }))!.length, 512);
  });
});

describe("decodePacket", () => {
  it("round-trips padded and unpadded packets", () => {
    const original = basePacket({ recipientID: recipient, signature: new Uint8Array(64).fill(1), isRSR: true });
    for (const padding of [true, false]) {
      const decoded = decodePacket(encodePacket(original, { padding })!)!;
      assert.deepEqual(decoded, original);
    }
  });

  it("compresses repetitive payloads and restores them", () => {
    const payload = new TextEncoder().encode("abc".repeat(200));
    const bytes = encodePacket(basePacket({ payload }), { padding: false })!;
    assert.equal(bytes[11]! & Flags.isCompressed, Flags.isCompressed);
    assert.ok(bytes.length < payload.length);
    assert.deepEqual(decodePacket(bytes)!.payload, payload);
  });

  it("does not compress high-entropy payloads", () => {
    const payload = crypto.getRandomValues(new Uint8Array(500));
    const bytes = encodePacket(basePacket({ payload }), { padding: false })!;
    assert.equal(bytes[11]! & Flags.isCompressed, 0);
  });

  it("rejects truncated and malformed input", () => {
    const bytes = encodePacket(basePacket(), { padding: false })!;
    assert.equal(decodePacket(bytes.subarray(0, bytes.length - 1)), null);
    assert.equal(decodePacket(new Uint8Array(10)), null);
    const badVersion = bytes.slice();
    badVersion[0] = 9;
    assert.equal(decodePacket(badVersion), null);
  });

  it("rejects payloads above the per-type cap", () => {
    // A ping is a control packet capped at 4 KiB.
    const big = basePacket({ version: 2, type: MessageType.ping, payload: crypto.getRandomValues(new Uint8Array(5000)) });
    assert.equal(decodePacket(encodePacket(big, { padding: false })!), null);
  });

  it("rejects compression bombs by ratio", () => {
    const bytes = encodePacket(basePacket({ payload: new Uint8Array(1000) }), { padding: false })!;
    // Claim an original size far beyond what the compressed bytes could expand to.
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    view.setUint16(22, 0xffff);
    assert.equal(decodePacket(bytes), null);
  });
});

describe("signingBytes", () => {
  it("ignores TTL, RSR and signature so relays do not break signatures", () => {
    const a = signingBytes(basePacket({ ttl: 7 }))!;
    const b = signingBytes(basePacket({ ttl: 2, isRSR: true, signature: new Uint8Array(64) }))!;
    assert.equal(toHex(a), toHex(b));
  });
});

describe("padding", () => {
  it("unpad reverses pad and leaves unpadded data alone", () => {
    const data = fromHex("0102030405");
    assert.deepEqual(unpad(pad(data, 32)), data);
    const notPadded = fromHex("010203");
    assert.equal(unpad(notPadded), notPadded);
  });
});

describe("fragmentation", () => {
  const big = basePacket({ payload: crypto.getRandomValues(new Uint8Array(3000)), recipientID: recipient });

  it("reassembles out-of-order fragments with duplicates", () => {
    const fragments = fragmentPacket(big, { chunkSize: 400 });
    assert.ok(fragments.length > 1);
    const assembler = new FragmentAssembler();
    const shuffled = [...fragments].reverse();
    shuffled.splice(1, 0, shuffled[0]!);
    let result: Packet | null = null;
    for (const f of shuffled) {
      const wire = decodePacket(encodePacket(f)!)!;
      result = assembler.add(wire) ?? result;
    }
    assert.notEqual(result, null);
    assert.deepEqual(result!.payload, big.payload);
    assert.equal(result!.ttl, 0);
    assert.equal(assembler.inFlight, 0);
  });

  it("rejects a reassembly whose type differs from the fragments' claim", () => {
    const fragments = fragmentPacket(big, { chunkSize: 400 });
    for (const f of fragments) f.payload[12] = MessageType.ping;
    const assembler = new FragmentAssembler();
    assert.equal(fragments.map((f) => assembler.add(f)).every((r) => r === null), true);
  });

  it("expires stale assemblies", () => {
    const fragments = fragmentPacket(big, { chunkSize: 400 });
    const assembler = new FragmentAssembler({ timeoutMs: 1000 });
    assembler.add(fragments[0]!, 0);
    assert.equal(assembler.inFlight, 1);
    assembler.expire(5000);
    assert.equal(assembler.inFlight, 0);
  });

  it("evicts the oldest assembly when full", () => {
    const assembler = new FragmentAssembler({ maxInFlight: 2 });
    for (let i = 0; i < 3; i++) {
      const [first] = fragmentPacket(big, { chunkSize: 400 });
      assembler.add(first!, i);
    }
    assert.equal(assembler.inFlight, 2);
  });
});
