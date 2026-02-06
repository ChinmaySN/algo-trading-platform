'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

interface BrokerAccount {
  id: string;
  broker: string;
  clientId: string;
  accountHolderName?: string;
  createdAt: string;
}

export default function BrokerAccountsPage() {
  const [accounts, setAccounts] = useState<BrokerAccount[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

  // Form state
  const [formData, setFormData] = useState({
    broker: 'ANGEL_ONE',
    clientId: '',
    apiKey: '',
    apiSecret: '',
    totpSeed: '',
    mpin: '',
  });

  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    fetchAccounts();
  }, []);

  const fetchAccounts = async () => {
    try {
      setLoading(true);
      // In production, you'd use actual JWT token from auth context
      const token = localStorage.getItem('jwt_token') || 'DEMO_TOKEN';
      
      const response = await fetch(`${apiUrl}/broker-accounts`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        setAccounts(data);
      } else if (response.status === 401) {
        setError('Authentication required. Please login first.');
      } else {
        setError('Failed to fetch broker accounts');
      }
    } catch (err) {
      setError('Backend connection failed. Make sure the server is running.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      // In production, you'd use actual JWT token from auth context
      const token = localStorage.getItem('jwt_token') || 'DEMO_TOKEN';
      
      const response = await fetch(`${apiUrl}/broker-accounts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        const newAccount = await response.json();
        setAccounts([newAccount, ...accounts]);
        setShowAddForm(false);
        // Reset form
        setFormData({
          broker: 'ANGEL_ONE',
          clientId: '',
          apiKey: '',
          apiSecret: '',
          totpSeed: '',
          mpin: '',
        });
        alert('✅ Broker account linked successfully!');
      } else {
        const error = await response.json();
        setError(error.message || 'Failed to link broker account');
      }
    } catch (err) {
      setError('Failed to link broker account. Check your connection.');
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDelete = async (accountId: string, clientId: string) => {
    if (!confirm(`Are you sure you want to delete broker account ${clientId}? This action cannot be undone.`)) {
      return;
    }

    try {
      const token = localStorage.getItem('jwt_token') || 'DEMO_TOKEN';
      
      const response = await fetch(`${apiUrl}/broker-accounts/${accountId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (response.ok) {
        setAccounts(accounts.filter(acc => acc.id !== accountId));
        alert('✅ Broker account deleted successfully');
      } else {
        const error = await response.json().catch(() => ({ message: 'Failed to delete account' }));
        alert(`❌ Error: ${error.message}`);
      }
    } catch (error) {
      alert('❌ Failed to delete account. Check your connection.');
      console.error(error);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-gray-600">Loading broker accounts...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto px-4 py-8">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Broker Accounts</h1>
            <p className="text-gray-600 mt-2">Manage your broker connections</p>
          </div>
          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
          >
            {showAddForm ? 'Cancel' : '+ Link Broker Account'}
          </button>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-4 mb-6">
            <p className="font-medium">⚠️ {error}</p>
          </div>
        )}

        {/* Add Broker Account Form */}
        {showAddForm && (
          <div className="bg-white rounded-lg shadow-md p-6 mb-8">
            <h2 className="text-xl font-semibold mb-6">Link Angel One Account</h2>
            
            <form onSubmit={handleSubmit}>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Broker
                  </label>
                  <select
                    value={formData.broker}
                    onChange={(e) => setFormData({ ...formData, broker: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 bg-white"
                    disabled
                  >
                    <option value="ANGEL_ONE">Angel One</option>
                  </select>
                  <p className="mt-1 text-sm text-gray-500">Currently only Angel One is supported</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Client ID <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.clientId}
                    onChange={(e) => setFormData({ ...formData, clientId: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 bg-white"
                    placeholder="e.g., A123456"
                    required
                  />
                  <p className="mt-1 text-sm text-gray-500">Your Angel One trading account ID</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    API Key <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.apiKey}
                    onChange={(e) => setFormData({ ...formData, apiKey: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono"
                    placeholder="Your API Key"
                    required
                  />
                  <p className="mt-1 text-sm text-gray-500">Get this from Angel One API section</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    API Secret <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    value={formData.apiSecret}
                    onChange={(e) => setFormData({ ...formData, apiSecret: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono"
                    placeholder="Your API Secret (UUID format)"
                    required
                  />
                  <p className="mt-1 text-sm text-gray-500">Keep this secret safe</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    TOTP Secret <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.totpSeed}
                    onChange={(e) => setFormData({ ...formData, totpSeed: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono"
                    placeholder="Your TOTP secret key"
                    required
                  />
                  <p className="mt-1 text-sm text-gray-500">For 2FA authentication (base32 format)</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    MPIN <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    value={formData.mpin || ''}
                    onChange={(e) => setFormData({ ...formData, mpin: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono"
                    placeholder="4-6 digit MPIN"
                    maxLength={6}
                    required
                  />
                  <p className="mt-1 text-sm text-gray-500">Required for automated webhook trading (encrypted storage)</p>
                </div>
              </div>

              <div className="mt-6 flex gap-4">
                <button
                  type="submit"
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
                >
                  Link Account
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-6 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400 transition"
                >
                  Cancel
                </button>
              </div>
            </form>

            <div className="mt-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
              <h3 className="font-semibold text-blue-900 mb-2">🔒 Security Note</h3>
              <p className="text-sm text-blue-800">
                Your credentials are encrypted with AES-256 before storage. They are only decrypted when placing actual trades.
              </p>
            </div>
          </div>
        )}

        {/* Broker Accounts List */}
        <div className="bg-white rounded-lg shadow-md p-6">
          {accounts.length === 0 ? (
            <div className="text-center py-12">
              <div className="text-gray-400 mb-4">
                <svg className="mx-auto h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <h3 className="text-lg font-medium text-gray-900 mb-2">No broker accounts yet</h3>
              <p className="text-gray-600 mb-4">Link your Angel One account to start trading</p>
              <button
                onClick={() => setShowAddForm(true)}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
              >
                Link Your First Account
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {accounts.map((account) => (
                <div key={account.id} className="border border-gray-200 rounded-lg p-6 hover:border-blue-500 transition">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <h3 className="text-lg font-semibold text-gray-900">{account.broker}</h3>
                        <span className="px-2 py-1 text-xs bg-green-100 text-green-800 rounded">Active</span>
                      </div>
                      {account.accountHolderName && account.accountHolderName !== 'Unknown' && (
                        <p className="text-base font-medium text-gray-900 mb-1">👤 {account.accountHolderName}</p>
                      )}
                      <p className="text-sm text-gray-600">Client ID: <span className="font-mono">{account.clientId}</span></p>
                      <p className="text-xs text-gray-500 mt-1">
                        Linked on {new Date(account.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>

                  {/* Broker Account UUID - Important for Strategy Creation */}
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mt-4">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <p className="text-sm font-medium text-blue-900 mb-1">
                          Broker Account ID (Use this when creating strategies)
                        </p>
                        <div className="flex items-center gap-2">
                          <code className="text-sm bg-white px-3 py-1 rounded border border-blue-200 text-blue-800 font-mono break-all">
                            {account.id}
                          </code>
                          <button
                            onClick={() => copyToClipboard(account.id, account.id)}
                            className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 transition flex-shrink-0"
                          >
                            {copiedId === account.id ? '✓ Copied!' : 'Copy'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="mt-4 flex gap-2">
                    <Link
                      href={`/strategies?brokerAccountId=${account.id}`}
                      className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition text-sm"
                    >
                      Create Strategy with this Account
                    </Link>
                    <button
                      onClick={() => handleDelete(account.id, account.clientId)}
                      className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition text-sm"
                    >
                      Delete Account
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* How to Get Credentials */}
        <div className="mt-8 bg-yellow-50 border border-yellow-200 rounded-lg p-6">
          <h2 className="text-xl font-semibold text-yellow-900 mb-3">📝 How to Get Angel One API Credentials</h2>
          <ol className="list-decimal list-inside space-y-2 text-yellow-800">
            <li>Log in to your Angel One account</li>
            <li>Go to <strong>My Profile → API</strong> section</li>
            <li>Generate your API Key and Secret (if not already done)</li>
            <li>Copy your <strong>Client ID</strong> (your trading account ID)</li>
            <li>Copy your <strong>API Key</strong> and <strong>API Secret</strong></li>
            <li>For TOTP: Use the secret key shown during 2FA setup (base32 format)</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
