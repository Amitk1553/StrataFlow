'use client';
import { useActionState, useState } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { signIn, signUp } from '../actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
export function LoginForm({ registering = false }) {
  const [state, action, pending] = useActionState(registering ? signUp : signIn, {});
  const [visible, setVisible] = useState(false);
  return <form action={action} className="login-form">
    <label htmlFor="email">Email address</label>
    <Input type="email" name="email" id="email" defaultValue={state.email} placeholder="you@company.com" autoComplete="username" required maxLength={254}/>
    <label htmlFor="password">Password</label>
    <div className="password-wrap"><Input type={visible?'text':'password'} name="password" id="password" autoComplete={registering?'new-password':'current-password'} minLength={registering ? 8 : undefined} placeholder={registering?'At least 8 characters':'Enter your password'} required/>
      <button type="button" className="reveal" aria-label={visible?'Hide password':'Show password'} onClick={() => setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
    {state.message && <p role="alert" className="alert">{state.message}</p>}
    <Button type="submit" disabled={pending}>{registering ? (pending?'Creating account…':'Create account') : (pending?'Signing in…':'Sign in')}<ArrowRight size={18}/></Button>
  </form>;
}
