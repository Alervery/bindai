import {copyFile, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const source=fileURLToPath(new URL('./art/skins/catgirl/',import.meta.url));
export const skinAssets=['bindai-icon-catgirl.png','bindai-character-catgirl.png','bindai-library-banner-catgirl.png'];
export async function copySkinAssets(output){
  await mkdir(output,{recursive:true});
  for(const name of skinAssets)await copyFile(path.join(source,name),path.join(output,name));
}
