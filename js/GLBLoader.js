/*
 * 轻量 glTF 2.0 / GLB 解析器（适配 HexGL 内置 Three.js r50）
 * 只解析本项目低模跑车所需的子集：POSITION/NORMAL/TEXCOORD_0/indices、
 * PBR metallicRoughness → r50 MeshPhongMaterial 近似、内嵌 PNG 贴图、节点层级。
 * 原始 GLB 资产保持标准 glTF 2.0 PBR 规范，可用任意 glTF 查看器打开。
 * 基于 HexGL (MIT) 改造新增，仅个人学习测试使用。
 */
(function(global) {
  var bkcore = global.bkcore = global.bkcore || {};
  bkcore.loaders = bkcore.loaders || {};

  function base64FromBytes(bytes) {
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    var out = '';
    for (var i = 0; i < bytes.length; i += 3) {
      var b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0,
          b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += chars[b0 >> 2];
      out += chars[((b0 & 3) << 4) | (b1 >> 4)];
      out += i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : '=';
      out += i + 2 < bytes.length ? chars[b2 & 63] : '=';
    }
    return out;
  }

  function readAccessor(gltf, bin, index) {
    var acc = gltf.accessors[index];
    var bv = gltf.bufferViews[acc.bufferView];
    var comps = acc.type === 'VEC3' ? 3 : acc.type === 'VEC2' ? 2 : 1;
    var size = acc.componentType === 5126 ? 4 : acc.componentType === 5123 ? 2 : 4;
    var stride = bv.byteStride || comps * size;
    var base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    var out = new Array(acc.count * comps);
    for (var i = 0; i < acc.count; i++) {
      for (var c = 0; c < comps; c++) {
        var off = base + i * stride + c * size;
        if (acc.componentType === 5126) out[i * comps + c] = bin.getFloat32(off, true);
        else if (acc.componentType === 5123) out[i * comps + c] = bin.getUint16(off, true);
        else out[i * comps + c] = bin.getUint32(off, true);
      }
    }
    return out;
  }

  function toHex(rgb) {
    var r = Math.max(0, Math.min(255, Math.round(rgb[0] * 255)));
    var g = Math.max(0, Math.min(255, Math.round(rgb[1] * 255)));
    var b = Math.max(0, Math.min(255, Math.round(rgb[2] * 255)));
    return (r << 16) | (g << 8) | b;
  }

  function pbrToPhong(def, textures) {
    var pbr = def.pbrMetallicRoughness || {};
    var bc = pbr.baseColorFactor || [1, 1, 1, 1];
    var metallic = pbr.metallicFactor == null ? 1 : pbr.metallicFactor;
    var roughness = pbr.roughnessFactor == null ? 1 : pbr.roughnessFactor;
    var specVal = Math.round(0x18 + metallic * 0xb8);
    var spec = (specVal << 16) | (specVal << 8) | specVal;
    var opts = {
      name: def.name || 'GLBMaterial',
      color: toHex(bc),
      ambient: toHex([bc[0] * 0.42, bc[1] * 0.42, bc[2] * 0.42]),
      specular: spec,
      shininess: Math.round(12 + (1 - roughness) * 85),
      doubleSided: !!def.doubleSided,
      transparent: def.alphaMode === 'BLEND' || bc[3] < 1,
      opacity: bc[3] == null ? 1 : bc[3],
      emissive: def.emissiveFactor ? toHex(def.emissiveFactor) : 0x000000
    };
    if (opts.transparent && opts.opacity < 0.95) opts.depthWrite = false;
    if (def.name === 'Glass') {
      opts.specular = 0x99ddff;
      opts.shininess = 95;
      opts.ambient = 0x102436;
    }
    var mat = new THREE.MeshPhongMaterial(opts);
    mat.name = opts.name;
    if (pbr.baseColorTexture && textures[pbr.baseColorTexture.index]) {
      mat.map = textures[pbr.baseColorTexture.index];
    }
    return mat;
  }

  function parse(arrayBuffer) {
    var view = new DataView(arrayBuffer);
    if (view.getUint32(0, true) !== 0x46546C67) throw new Error('Invalid GLB magic');
    var version = view.getUint32(4, true);
    if (version !== 2) throw new Error('Unsupported glTF version ' + version);
    var total = view.getUint32(8, true);
    var offset = 12, json = null, bin = null;
    while (offset < total) {
      var len = view.getUint32(offset, true);
      var type = view.getUint32(offset + 4, true);
      var chunk = new Uint8Array(arrayBuffer, offset + 8, len);
      if (type === 0x4E4F534A) {
        json = JSON.parse(new TextDecoder('utf-8').decode(chunk));
      } else if (type === 0x004E4942) {
        bin = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      }
      offset += 8 + len;
    }
    if (!json || !bin) throw new Error('GLB missing JSON or BIN chunk');

    // 内嵌贴图 → data URI
    var textures = [];
    for (var t = 0; t < (json.textures || []).length; t++) {
      var ti = json.textures[t];
      var img = json.images[ti.source];
      if (img == null || img.bufferView == null) { textures.push(null); continue; }
      var bv = json.bufferViews[img.bufferView];
      var bytes = new Uint8Array(bin.buffer, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength);
      let tex = new THREE.Texture(null, new THREE.UVMapping(),
        THREE.RepeatWrapping, THREE.RepeatWrapping);
      let image = new Image();
      var uri = 'data:' + (img.mimeType || 'image/png') + ';base64,' + base64FromBytes(bytes);
      tex.__src = uri;
      tex.__image = image; // 保持引用，防止异步解码期间被 GC
      image.onerror = function() { console.warn('GLB texture decode failed: ' + (img.name || '')); };
      image.onload = function() { tex.__loaded = true; tex.image = this; tex.needsUpdate = true; };
      image.src = uri;
      textures.push(tex);
    }
    var materials = (json.materials || []).map(function(m) { return pbrToPhong(m, textures); });

    // 网格 → THREE.Geometry 列表：meshIndex -> [ {geometry, material} ]
    var meshPrimitives = [];
    for (var mi = 0; mi < (json.meshes || []).length; mi++) {
      var prims = [];
      var primList = json.meshes[mi].primitives || [];
      for (var pi = 0; pi < primList.length; pi++) {
        var pr = primList[pi];
        var pos = readAccessor(json, bin, pr.attributes.POSITION);
        var nrm = pr.attributes.NORMAL != null ? readAccessor(json, bin, pr.attributes.NORMAL) : null;
        var uv = pr.attributes.TEXCOORD_0 != null ? readAccessor(json, bin, pr.attributes.TEXCOORD_0) : null;
        var indices = readAccessor(json, bin, pr.indices);
        var geo = new THREE.Geometry();
        for (var v = 0; v < pos.length; v += 3) {
          geo.vertices.push(new THREE.Vector3(pos[v], pos[v + 1], pos[v + 2]));
        }
        for (var f = 0; f < indices.length; f += 3) {
          var a = indices[f], b = indices[f + 1], c = indices[f + 2];
          var face = new THREE.Face3(a, b, c);
          if (nrm) {
            face.vertexNormals = [
              new THREE.Vector3(nrm[a * 3], nrm[a * 3 + 1], nrm[a * 3 + 2]),
              new THREE.Vector3(nrm[b * 3], nrm[b * 3 + 1], nrm[b * 3 + 2]),
              new THREE.Vector3(nrm[c * 3], nrm[c * 3 + 1], nrm[c * 3 + 2])
            ];
          }
          geo.faces.push(face);
          if (uv) {
            geo.faceVertexUvs[0].push([
              new THREE.UV(uv[a * 2], uv[a * 2 + 1]),
              new THREE.UV(uv[b * 2], uv[b * 2 + 1]),
              new THREE.UV(uv[c * 2], uv[c * 2 + 1])
            ]);
          }
        }
        if (!nrm) geo.computeVertexNormals();
        prims.push({
          geometry: geo,
          material: materials[pr.material == null ? 0 : pr.material]
        });
      }
      meshPrimitives.push(prims);
    }

    return {
      name: (json.nodes[0] && json.nodes[0].name) || 'GLBCar',
      nodes: json.nodes,
      meshPrimitives: meshPrimitives,
      materials: materials,
      textures: textures
    };
  }

  function instantiate(template) {
    var root = new THREE.Object3D();
    root.name = template.name;
    var wheels = [];
    function build(nodeIndex, parent) {
      var node = template.nodes[nodeIndex];
      var obj = new THREE.Object3D();
      obj.name = node.name || ('Node' + nodeIndex);
      if (node.translation) obj.position.set(node.translation[0], node.translation[1], node.translation[2]);
      if (node.rotation) obj.quaternion.set(node.rotation[0], node.rotation[1], node.rotation[2], node.rotation[3]);
      if (node.scale) obj.scale.set(node.scale[0], node.scale[1], node.scale[2]);
      if (node.mesh != null) {
        var prims = template.meshPrimitives[node.mesh] || [];
        for (var i = 0; i < prims.length; i++) {
          obj.add(new THREE.Mesh(prims[i].geometry, prims[i].material));
        }
      }
      parent.add(obj);
      if (/^Wheel_(FL|FR|RL|RR)$/.test(obj.name)) wheels.push(obj);
      var children = node.children || [];
      for (var c = 0; c < children.length; c++) build(children[c], obj);
    }
    build(0, root);
    root._wheels = wheels;
    root._updateWheels = function(speed) {
      for (var i = 0; i < wheels.length; i++) wheels[i].rotation.x -= speed * 0.18;
    };
    return root;
  }

  function load(url, callback, onerror) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'arraybuffer';
    xhr.onload = function() {
      if (xhr.status === 200 || xhr.status === 0) {
        try { callback(parse(xhr.response)); }
        catch (e) { if (onerror) onerror(e); }
      } else if (onerror) onerror(new Error('HTTP ' + xhr.status));
    };
    xhr.onerror = function() { if (onerror) onerror(new Error('Network error')); };
    xhr.send();
  }

  bkcore.loaders.GLBLoader = {
    parse: parse,
    instantiate: instantiate,
    load: load
  };
})(window);
