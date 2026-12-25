import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import Link from 'next/link'

import AuthCard from '@directwerk/ui/components/auth-card'

import LoginForm from '@/app/login/LoginForm'

export default function LoginPage() {
    return (
        <AuthCard
            description="Sign in with a platform administrator account."
            footer={
                <>
                    Platform access only. Tenant members sign in through
                    directwerk-studio. · <Link className={style({textDecoration: 'underline'})} href="/imprint">Imprint</Link>
                    {' · '}
                    <Link className={style({textDecoration: 'underline'})} href="/privacy">Privacy</Link>
                </>
            }
            title="Directwerk platform admin"
        >
            <LoginForm />
        </AuthCard>
    )
}
