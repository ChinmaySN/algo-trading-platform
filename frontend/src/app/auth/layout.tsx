import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Authentication - Algo Trading SaaS',
  description: 'Sign in or create an account',
}

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Simple header for auth pages */}
      <header className="bg-slate-900 text-white shadow-lg">
        <div className="container mx-auto px-4 py-4">
          <Link href="/" className="text-2xl font-bold hover:text-blue-400 transition">
            Algo Execution SaaS
          </Link>
        </div>
      </header>

      {/* Auth content centered */}
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        {children}
      </main>

      {/* Footer */}
      <footer className="bg-slate-100 border-t">
        <div className="container mx-auto px-4 py-4 text-center text-sm text-slate-600">
          © 2026 Algo Execution SaaS
        </div>
      </footer>
    </div>
  )
}
