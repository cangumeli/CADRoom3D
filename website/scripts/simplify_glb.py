#!/usr/bin/env python3
"""Decimate every triangle primitive of a positions-only GLB (quadric), keeping nodes/materials/names."""
import json, struct, sys
import numpy as np, fast_simplification

def read(p):
    b = open(p, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl])
    o = 20 + jl; bl = struct.unpack('<I', b[o:o + 4])[0]; bin_ = b[o + 8:o + 8 + bl]
    return j, bin_

def acc(j, bin_, i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
    dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]
    nc = {'SCALAR': 1, 'VEC3': 3}[a['type']]
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(bin_, dt, a['count'] * nc, off).reshape(a['count'], nc) if nc > 1 else np.frombuffer(bin_, dt, a['count'], off)

def main(src, dst, target):
    j, bin_ = read(src)
    chunks, views, accs = [], [], []
    def add(arr, target_kind, typ, ctype, minmax=False):
        data = arr.tobytes(); off = sum(len(c) for c in chunks)
        chunks.append(data + b'\0' * (-len(data) % 4))
        views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data), 'target': target_kind})
        a = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': len(arr), 'type': typ}
        if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        accs.append(a); return len(accs) - 1
    for m in j['meshes']:
        for pr in m['primitives']:
            P = acc(j, bin_, pr['attributes']['POSITION']).astype(np.float32)
            F = acc(j, bin_, pr['indices']).reshape(-1, 3).astype(np.int64)
            if len(F) > target:
                P, F = fast_simplification.simplify(P, F, target_reduction=1 - target / len(F))
            pr['attributes'] = {'POSITION': add(np.ascontiguousarray(P, np.float32), 34962, 'VEC3', 5126, True)}
            pr['indices'] = add(np.ascontiguousarray(F.ravel(), np.uint32), 34963, 'SCALAR', 5125)
            print(m['name'], len(F), 'tris')
    blob = b''.join(chunks)
    j['accessors'], j['bufferViews'], j['buffers'] = accs, views, [{'byteLength': len(blob)}]
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob))
    out += struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob
    open(dst, 'wb').write(out)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]))
