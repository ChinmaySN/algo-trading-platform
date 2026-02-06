import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase'

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const token = requestUrl.searchParams.get('token')
  const user = requestUrl.searchParams.get('user')

  // Handle backend API OAuth (Google OAuth from backend)
  if (token && user) {
    // Create HTML page that stores token in localStorage and redirects
    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Authentication Successful</title>
        </head>
        <body>
          <script>
            try {
              localStorage.setItem('token', ${JSON.stringify(token)});
              localStorage.setItem('user', ${JSON.stringify(user)});
              // Force a full page reload to update auth state
              window.location.href = '/';
            } catch (e) {
              console.error('Failed to store auth data:', e);
              window.location.href = '/auth/login?error=Failed to store credentials';
            }
          </script>
          <div style="display: flex; align-items: center; justify-content: center; min-height: 100vh; font-family: Arial, sans-serif;">
            <p>Authentication successful! Redirecting...</p>
          </div>
        </body>
      </html>
    `
    return new NextResponse(html, {
      headers: { 
        'Content-Type': 'text/html',
        'Cache-Control': 'no-store',
      },
    })
  }

  // Handle Supabase Magic Link OAuth
  if (code) {
    const supabase = createClient()
    if (supabase) {
      await supabase.auth.exchangeCodeForSession(code)
    }
  }

  // Redirect to home page after successful authentication
  return NextResponse.redirect(new URL('/', request.url))
}
