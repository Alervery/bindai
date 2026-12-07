import { createContext, useContext, useEffect, useState, type ImgHTMLAttributes } from 'react'
import { Sun, Moon, Monitor, Cat } from 'lucide-react'
import { THEME_KEY, SKIN_KEY, APPEARANCE_EVENT, themeMode, skinMode, resolvedDark, skinAsset, appearanceLabel } from '../../extension/appearance.js'
import './appearance.css'

type Theme = 'light' | 'dark' | 'system'
type Skin = 'original' | 'catgirl'
function read() {
  return {theme:themeMode(localStorage.getItem(THEME_KEY)) as Theme, skin:skinMode(localStorage.getItem(SKIN_KEY)) as Skin}
}
export function useAppearance() {
  const [preferences, setPreferences] = useState(read)
  const [mediaDark, setMediaDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const [systemDark, setSystemDark] = useState<boolean | undefined>(() => (window as any).__bindaiBootstrap?.systemDark)
  const [error, setError] = useState('')
  const dark = resolvedDark(preferences.theme, systemDark ?? mediaDark)
  useEffect(() => {
    const media=window.matchMedia('(prefers-color-scheme: dark)')
    const updateMedia=()=>setMediaDark(media.matches)
    const updatePreferences=()=>setPreferences(read())
    const saveFailure=()=>setError('外观设置未写入应用存储，请重试。')
    const nativeTheme=(event: Event)=>{const value=(event as CustomEvent).detail?.dark;if(typeof value==='boolean')setSystemDark(value)}
    media.addEventListener('change',updateMedia)
    window.addEventListener(APPEARANCE_EVENT,updatePreferences)
    window.addEventListener('storage',updatePreferences)
    window.addEventListener('bindai-system-theme',nativeTheme)
    window.addEventListener('bili-preference-error',saveFailure)
    return ()=>{
      media.removeEventListener('change',updateMedia)
      window.removeEventListener(APPEARANCE_EVENT,updatePreferences)
      window.removeEventListener('storage',updatePreferences)
      window.removeEventListener('bindai-system-theme',nativeTheme)
      window.removeEventListener('bili-preference-error',saveFailure)
    }
  },[])
  useEffect(()=>{
    document.documentElement.dataset.theme=dark?'dark':'light'
    document.documentElement.dataset.skin=preferences.skin
    document.documentElement.style.colorScheme=dark?'dark':'light'
    document.documentElement.style.background=dark?'#171c26':'#f5f7fc'
    document.documentElement.style.setProperty('--bindai-library-banner',`url("${skinAsset('bindai-library-banner.png',preferences.skin)}")`)
  },[dark,preferences.skin])
  const save=(key:string,value:string)=>{
    try{localStorage.setItem(key,value);setPreferences(read());setError('');window.dispatchEvent(new Event(APPEARANCE_EVENT))}
    catch{setError('外观设置未保存，请检查应用存储后重试。')}
  }
  return {...preferences,dark,error,setSystemDark,
    setTheme:(value:Theme)=>save(THEME_KEY,themeMode(value)),
    setSkin:(value:Skin)=>save(SKIN_KEY,skinMode(value))}
}
type Appearance = ReturnType<typeof useAppearance>
const Context=createContext<Appearance|null>(null)
export const AppearanceProvider=Context.Provider
export function useCurrentAppearance(){return useContext(Context)}
export function CharacterImage(props:ImgHTMLAttributes<HTMLImageElement>){
  const appearance=useCurrentAppearance()
  return <img {...props} src={skinAsset(props.src,appearance?.skin || 'original')} data-bindai-art={appearance?.skin || 'original'}/>
}
export function useAppearanceSummary(fallbackDark:boolean){
  const value=useCurrentAppearance()
  return value?appearanceLabel(value.theme,value.skin):(fallbackDark?'夜间模式':'浅色模式')
}
export function AppearanceSettings(){
  const appearance=useCurrentAppearance()
  if(!appearance)return null
  const choices=[{id:'light',title:'浅色模式',detail:'明亮清晰，适合日间',Icon:Sun},
    {id:'dark',title:'夜间模式',detail:'柔和暗色，适合夜间',Icon:Moon},
    {id:'system',title:'跟随系统',detail:'随设备自动切换明暗',Icon:Monitor}] as const
  return <div className="m-appearance-settings">
    <h3>主题模式</h3>
    <div className="m-theme-options m-theme-three" role="group" aria-label="阅读主题">
      {choices.map(({id,title,detail,Icon})=><button key={id} type="button" aria-label={title} aria-pressed={appearance.theme===id} onClick={()=>appearance.setTheme(id)}>
        <Icon size={23}/><strong>{title}</strong><small>{detail}</small>
      </button>)}
    </div>
    <h3>角色皮肤</h3>
    <section className={'m-character-skin'+(appearance.skin==='catgirl'?' is-catgirl':'')}>
      <label className="m-character-skin-toggle">
        <input type="checkbox" aria-label="猫娘版绊代酱" checked={appearance.skin==='catgirl'} onChange={e=>appearance.setSkin(e.target.checked?'catgirl':'original')}/>
        <span><strong><Cat size={18}/>猫娘版绊代酱</strong><small>给绊代酱加一对猫耳，原版随时可切回。</small></span>
      </label>
      <div className="m-character-skin-preview">
        <CharacterImage src="bindai-icon.png" alt={appearance.skin==='catgirl'?'猫娘版绊代酱头像预览':'原版绊代酱头像预览'}/>
        <div><strong>{appearance.skin==='catgirl'?'猫娘特别版':'原版绊代酱'}</strong><p>头像、立绘和学习库横幅一起切换。</p></div>
      </div>
    </section>
    <p className="m-hint">主题与皮肤分别记住，选择后自动保存到此设备。</p>
    {appearance.error&&<p className="m-error" role="alert">{appearance.error}</p>}
  </div>
}
