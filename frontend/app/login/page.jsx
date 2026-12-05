import { Brand } from '@/components/brand';
import { LoginForm } from './form';
export default function LoginPage() {
  return <main className="login-layout">
    <section className="login-pane"><Brand/><div className="login-main">
      <div className="eyebrow"><i/> Road inspection workspace</div>
      <h1>Sign in</h1><p className="lead">Enter your project account details to continue.</p>
      <LoginForm/>
    </div></section>
    <aside className="drawing" aria-label="Illustrated road pavement cross section">
      <div className="drawing-title"><span className="stamp">SECTION A–A</span><h2>Pavement layers</h2></div>
      <div className="model" aria-hidden="true">
        {['BC','DBM','WMM','GSB','Subgrade','Embankment'].map((name,i) =>
          <div key={name} className={'stratum s'+i} style={{'--index':i}}><div className="slab"><span/></div><b>{name}</b></div>)}
      </div>
      <div className="drawing-foot">Typical road cross section <span>NTS</span></div>
    </aside>
  </main>;
}
