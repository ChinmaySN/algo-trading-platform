'use client'

import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import './globals.css'

const inter = Inter({ subsets: ['latin'] })

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [user, setUser] = useState<{ email: string } | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const router = useRouter()
  const pathname = usePathname()
  
  // Check if we're on an auth page synchronously
  const isAuthPage = pathname?.startsWith('/auth')

  useEffect(() => {
    // Check for logged in user
    const userStr = localStorage.getItem('user')
    const token = localStorage.getItem('token')
    
    if (userStr && token) {
      try {
        setUser(JSON.parse(userStr))
      } catch {
        // Invalid user data, clear it
        localStorage.removeItem('user')
        localStorage.removeItem('token')
      }
    }
    
    // Previously redirected unauthenticated users to the auth page.
    // For now we skip forcing auth so the app loads the main pages directly.
    
    setIsLoading(false)
  }, [isAuthPage, router])

  const handleSignOut = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    setUser(null)
    // return to root instead of auth page while auth is disabled
    router.push('/')
  }

  return (
    <html lang="en">
      <body className={inter.className}>
        {isAuthPage ? (
          // Auth pages use their own layout
          children
        ) : (
          // Regular pages with full navigation
          <div className="min-h-screen flex flex-col">
            {/* Header */}
            <header className="bg-slate-900 text-white shadow-lg">
              <div className="container mx-auto px-4 py-4">
                <div className="flex items-center justify-between">
                  <Link href="/" className="text-2xl font-bold hover:text-blue-400 transition">
                    Algo Execution SaaS
                  </Link>
                  
                  <nav className="flex gap-6 items-center">
                    <Link 
                      href="/" 
                      className="hover:text-blue-400 transition font-medium"
                    >
                      Dashboard
                    </Link>
                    <Link 
                      href="/broker-accounts" 
                      className="hover:text-blue-400 transition font-medium"
                    >
                      Broker Accounts
                    </Link>
                    <Link 
                      href="/strategies" 
                      className="hover:text-blue-400 transition font-medium"
                    >
                      Strategies
                    </Link>
                    <Link 
                      href="/positions" 
                      className="hover:text-blue-400 transition font-medium text-slate-400"
                    >
                      Positions
                    </Link>
                    <Link 
                      href="/orders" 
                      className="hover:text-blue-400 transition font-medium text-slate-400"
                    >
                      Orders
                    </Link>
                    {user ? (
                      <div className="ml-4 flex items-center gap-3">
                        <span className="text-sm text-slate-300">{user.email}</span>
                        <button
                          onClick={handleSignOut}
                          className="bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg transition font-medium"
                        >
                          Sign Out
                        </button>
                      </div>
                    ) : (
                      <Link 
                        href="/auth/login" 
                        className="ml-4 bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg transition font-medium"
                      >
                        Sign In
                      </Link>
                    )}
                  </nav>
                </div>
              </div>
            </header>

            {/* Main Content */}
            <main className="flex-1 container mx-auto px-4 py-8">
              {isLoading ? (
                <div className="flex items-center justify-center min-h-[50vh]">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
                </div>
              ) : (
                children
              )}
            </main>

            {/* Footer */}
            <footer className="bg-slate-100 border-t">
              <div className="container mx-auto px-4 py-4 text-center text-sm text-slate-600">
                © 2026 Algo Execution SaaS | Angel One Integration Active
              </div>
            </footer>
          </div>
        )}
      </body>
    </html>
  )
}
