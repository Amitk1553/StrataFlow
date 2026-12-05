import { Brand } from '@/components/brand';
import { LoginForm } from './form';
import Link from 'next/link';

export default async function LoginPage({ searchParams }) {
  const params = await searchParams;
  const registering = params.mode === 'signup';
  return <main className="login-layout">
    <section className="login-pane"><Brand/><div className="login-main">
      <div className="eyebrow"><i/> Road inspection workspace</div>
      <h1>{registering ? 'Create account' : 'Sign in'}</h1>
      <p className="lead">{registering ? 'Register as a contractor. An administrator can then assign your packages.' : 'Enter your project account details to continue.'}</p>
      {!registering && params.registered === '1' && <p className="notice" role="status">Account created. Sign in with your email and password.</p>}
      <LoginForm key={registering?'signup':'login'} registering={registering}/>
      <p>{registering ? 'Already registered? ' : 'New to StrataFlow? '}
        <Link className="text-button" href={registering ? '/login' : '/login?mode=signup'}>{registering ? 'Sign in' : 'Sign up'}</Link></p>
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
