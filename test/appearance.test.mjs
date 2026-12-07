import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {themeMode,skinMode,resolvedDark,skinAsset} from '../extension/appearance.js';

test('fresh and legacy defaults are light; explicit dark and system selections survive',()=>{
  for(const mode of ['auto',null,undefined,'unknown']){
    assert.equal(themeMode(mode),'light');
    assert.equal(resolvedDark(mode,true),false);
    assert.equal(resolvedDark(mode,false),false);
  }
  assert.equal(themeMode('system'),'system');
  assert.equal(resolvedDark('system',true),true);
  assert.equal(resolvedDark('system',false),false);
  assert.equal(resolvedDark('light',true),false);
  assert.equal(resolvedDark('dark',false),true);
});

test('catgirl changes only the three character assets and can always restore originals',()=>{
  for(const path of ['bindai-icon.png','./bindai-character.png','assets/bindai-character.webp','https://bindai.test/bindai-library-banner.png?v=2']){
    const variant=skinAsset(path,'catgirl');
    assert.match(variant,/-catgirl\.png(?:\?v=2)?$/);
    assert.equal(skinAsset(path,'original'),path);
  }
  for(const path of ['https://i.example/video-cover.png','bindai-icon-catgirl.png',undefined])assert.equal(skinAsset(path,'catgirl'),path);
  assert.equal(skinMode(null),'catgirl');
  assert.equal(skinMode(undefined),'catgirl');
  assert.equal(skinMode('original'),'original');
});

test('the original avatar, portrait and library banner remain byte-for-byte intact',()=>{
  const hashes={
    'bindai-icon.png':'9655c8724a32a4f9209d47d943859f5d69b9461c2b82600b9c733176c36f0dc2',
    'bindai-character.png':'e3a1960a7ff40b5cfe9fa46f44f4d3d87ac61f2583c542356d5da6a367070c26',
    'bindai-library-banner.png':'48520c62ff1a6b3776a1e79acfd6785c2067def18d40322877a98c5b0441caf9'
  };
  for(const dir of ['extension/mobile','android/standalone/mobile/web/art'])
    for(const [name,hash] of Object.entries(hashes))assert.equal(createHash('sha256').update(readFileSync(new URL('../'+dir+'/'+name,import.meta.url))).digest('hex'),hash);
});
