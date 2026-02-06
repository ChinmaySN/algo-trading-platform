'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

export default function Home() {
  const [backendStatus, setBackendStatus] = useState<'pending' | 'connected' | 'error'>('pending')
  const apiUrl = process.env.NEXT_PUBLIC_API_URL

  useEffect(() => {
    // Try to connect to backend health endpoint
    const checkBackend = async () => {
      try {
        const response = await fetch(`${apiUrl}/health`, {
          method: 'GET',
        })
        
        if (response.ok) {
          setBackendStatus('connected')
        } else {
          setBackendStatus('error')
        }
      } catch (error) {
        setBackendStatus('error')
      }
    }

    checkBackend()
  }, [apiUrl])

  return (
    <div className="max-w-4xl mx-auto">
      <div className="bg-white rounded-lg shadow-md p-8 mb-6">
        <h1 className="text-4xl font-bold text-slate-900 mb-4">
          Algo Execution Dashboard
        </h1>
        
        <div className="flex items-center gap-3 text-lg">
          <span className="text-slate-700">Backend connected:</span>
          <span
            className={`font-semibold ${
              backendStatus === 'connected'
                ? 'text-green-600'
                : backendStatus === 'error'
                ? 'text-red-600'
                : 'text-yellow-600'
            }`}
          >
            {backendStatus}
          </span>
          
          {backendStatus === 'connected' && (
            <span className="inline-flex h-3 w-3 rounded-full bg-green-500 animate-pulse" />
          )}
        </div>

        {apiUrl && (
          <p className="mt-4 text-sm text-slate-500">
            API URL: <code className="bg-slate-100 px-2 py-1 rounded">{apiUrl}</code>
          </p>
        )}
      </div>

      {/* Quick Actions */}
      <div className="bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg shadow-md p-6 mb-6 text-white">
        <h2 className="text-2xl font-bold mb-4">Quick Actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Link 
            href="/broker-accounts"
            className="bg-white/20 hover:bg-white/30 backdrop-blur-sm rounded-lg p-4 transition cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              <div>
                <h3 className="font-semibold text-lg">Link Broker</h3>
                <p className="text-sm text-white/80">Connect Angel One account</p>
              </div>
            </div>
          </Link>

          <Link 
            href="/strategies"
            className="bg-white/20 hover:bg-white/30 backdrop-blur-sm rounded-lg p-4 transition cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
              <div>
                <h3 className="font-semibold text-lg">Strategies</h3>
                <p className="text-sm text-white/80">Configure legs & targets</p>
              </div>
            </div>
          </Link>

          <div className="bg-white/20 hover:bg-white/30 backdrop-blur-sm rounded-lg p-4 transition cursor-pointer">
            <div className="flex items-center gap-3">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
              <div>
                <h3 className="font-semibold text-lg">Positions</h3>
                <p className="text-sm text-white/80">Track trades & P&L</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link href="/broker-accounts" className="block">
          <div className="bg-white rounded-lg shadow p-6 hover:shadow-lg transition cursor-pointer">
            <h3 className="text-lg font-semibold text-slate-900 mb-2">Broker Accounts</h3>
            <p className="text-3xl font-bold text-slate-700">0</p>
            <p className="text-sm text-slate-500 mt-2">Linked accounts</p>
          </div>
        </Link>

        <Link href="/strategies" className="block">
          <div className="bg-white rounded-lg shadow p-6 hover:shadow-lg transition cursor-pointer">
            <h3 className="text-lg font-semibold text-slate-900 mb-2">Strategies</h3>
            <p className="text-3xl font-bold text-slate-700">0</p>
            <p className="text-sm text-slate-500 mt-2">Active strategies</p>
          </div>
        </Link>

        <div className="bg-white rounded-lg shadow p-6 hover:shadow-lg transition">
          <h3 className="text-lg font-semibold text-slate-900 mb-2">Positions</h3>
          <p className="text-3xl font-bold text-slate-700">0</p>
          <p className="text-sm text-slate-500 mt-2">Open positions</p>
        </div>
      </div>

      {/* Setup Instructions */}
      <div className="mt-8 bg-blue-50 border border-blue-200 rounded-lg p-6">
        <h2 className="text-xl font-semibold text-blue-900 mb-3">🚀 Getting Started (3 Easy Steps)</h2>
        <ol className="list-decimal list-inside space-y-2 text-blue-800">
          <li><strong>Link your Angel One account</strong> - Add your API credentials securely</li>
          <li><strong>Create a strategy with legs</strong> - Configure symbols, quantities, stops, targets</li>
          <li><strong>Setup TradingView webhook</strong> - Copy strategy token and start trading!</li>
        </ol>
      </div>
    </div>
  )
}
