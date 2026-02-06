#!/bin/bash

# Ngrok setup script for webhook testing
echo "🚀 Starting ngrok tunnel for webhook testing..."
echo ""
echo "Make sure your backend is running on port 3001 first:"
echo "  npm run dev"
echo ""
echo "Then in another terminal, run this script:"
echo "  npm run ngrok"
echo ""
echo "Your ngrok URL will look like: https://abc123.ngrok.io"
echo "Use this URL in TradingView webhook settings:"
echo "  https://abc123.ngrok.io/webhook/tradingview"
echo ""
echo "Note: You need to sign up for ngrok at https://ngrok.com"
echo "and authenticate with: ngrok config add-authtoken YOUR_TOKEN"
echo ""

npm run ngrok