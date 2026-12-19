#!/usr/bin/env python3
"""Shrink Mint CC0 character GLBs for the web: 512px base-colour JPEG, no normal/metal maps.
Keeps geometry untouched. Usage: optimize_char_glb.py SRC_DIR OUT_DIR"""
import io, json, os, struct, sys
from PIL import Image

def read_glb(path):
    b = open(path, 'rb').read()
    assert b[:4] == b'glTF'
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    bo = 20 + jl
    bl = struct.unpack('<I', b[bo:bo + 4])[0]
    return j, b[bo + 8:bo + 8 + bl]

def write_glb(path, j, blob):
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    blob += b'\0' * ((4 - len(blob) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(blob)
    with open(path, 'wb') as f:
        f.write(b'glTF' + struct.pack('<II', 2, total))
        f.write(struct.pack('<I', len(js)) + b'JSON' + js)
        f.write(struct.pack('<I', len(blob)) + b'BIN\0' + blob)

def optimize(src, dst, px=512, quality=82):
    j, blob = read_glb(src)
    mats = j.get('materials', [])
    has_tex = any('baseColorTexture' in m.get('pbrMetallicRoughness', {}) for m in mats)
    new_views, new_blob = [], bytearray()
    remap = {}
    def add_view(old_view, data=None):
        key = id(old_view) if data is None else None
        if key is not None and key in remap:
            return remap[key]
        v = dict(old_view)
        off = new_blob.__len__()
        new_blob.extend(data if data is not None else blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
        pad = (4 - len(new_blob) % 4) % 4
        new_blob.extend(b'\0' * pad)
        v['byteOffset'] = off
        new_views.append(v)
        if key is not None:
            remap[key] = len(new_views) - 1
        return len(new_views) - 1
    for i, a in enumerate(j.get('accessors', [])):
        if 'bufferView' in a:
            a['bufferView'] = add_view(j['bufferViews'][a['bufferView']])
    j.pop('extensionsUsed', None)
    j.pop('extensionsRequired', None)
    if has_tex:
        tex0 = mats[0]['pbrMetallicRoughness']['baseColorTexture']['index']
        img_idx = j['textures'][tex0]['source']
        iv = j['images'][img_idx]['bufferView']
        raw = blob[j['bufferViews'][iv].get('byteOffset', 0):j['bufferViews'][iv].get('byteOffset', 0) + j['bufferViews'][iv]['byteLength']]
        im = Image.open(io.BytesIO(raw)).convert('RGB')
        im.thumbnail((px, px), Image.LANCZOS)
        out = io.BytesIO()
        im.save(out, 'JPEG', quality=quality, optimize=True)
        data = out.getvalue()
        img_view = add_view({'buffer': 0, 'byteLength': len(data)}, data)
        j['images'] = [{'bufferView': img_view, 'mimeType': 'image/jpeg'}]
        j['textures'] = [{'source': 0}]
        for m in mats:
            p = m.setdefault('pbrMetallicRoughness', {})
            p.pop('metallicRoughnessTexture', None)
            p['metallicFactor'] = 0.0
            p['roughnessFactor'] = 0.8
            p['baseColorTexture'] = {'index': 0}
            m.pop('normalTexture', None)
            m.pop('occlusionTexture', None)
            m.pop('emissiveTexture', None)
            m['doubleSided'] = True
    j['bufferViews'] = new_views
    j['buffers'] = [{'byteLength': len(new_blob)}]
    write_glb(dst, j, bytes(new_blob))
    return os.path.getsize(src), os.path.getsize(dst)

if __name__ == '__main__':
    src_dir, out_dir = sys.argv[1], sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)
    total_in = total_out = 0
    for f in sorted(os.listdir(src_dir)):
        if not f.endswith('.glb'): continue
        a, b = optimize(os.path.join(src_dir, f), os.path.join(out_dir, f))
        total_in += a; total_out += b
        print(f'{f:12s} {a//1024:5d} KB -> {b//1024:4d} KB')
    print(f'TOTAL {total_in/1048576:.1f} MB -> {total_out/1048576:.1f} MB')
