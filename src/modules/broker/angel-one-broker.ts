import { SmartAPI } from 'smartapi-javascript';
import * as crypto from 'crypto';
import * as thirtyTwo from 'thirty-two';
import { config } from '../../config/env';
import {
  BrokerClient,
  PlaceOrderParams,
  OrderResponse,
  Position,
  OrderSide,
  OrderType,
  ProductType,
  LoginResponse,
  LTPResponse,
  ExitOrderParams,
} from './broker-client.interface';
import { mapErrorCode } from './angel-one-errors';

/**
 * Angel One broker implementation using SmartAPI
 */
export class AngelOneBroker implements BrokerClient {
  private smartApi: SmartAPI;
  private isAuthenticated = false;
  private authToken: string | null = null;
  private feedToken: string | null = null;
  private refreshToken: string | null = null;
  private credentials: { apiKey: string; clientId: string; password: string; totpSecret: string } | null = null;

  constructor(credentials?: { apiKey: string; clientId: string; password: string; totpSecret: string }) {
    this.credentials = credentials || null;
    this.smartApi = new SmartAPI({
      api_key: credentials?.apiKey || config.angelOne.apiKey,
    });
  }

  /**
   * Build required headers for SmartAPI requests
   * Note: replace placeholder IP/MAC with real values if available
   */
  private buildHeaders(includeAuth = false): Record<string, string> {
    const apiKey = this.credentials?.apiKey || config.angelOne.apiKey || '';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-UserType': 'USER',
      'X-SourceID': 'WEB',
      'X-ClientLocalIP': '127.0.0.1',
      'X-ClientPublicIP': '0.0.0.0',
      'X-MACAddress': '00:00:00:00:00:00',
      'X-PrivateKey': apiKey,
    };

    if (includeAuth && this.authToken) {
      headers.Authorization = `Bearer ${this.authToken}`;
    }

    return headers;
  }

  /**
   * POST helper to call Angel One REST endpoints directly (used for login/token)
   */
  private async post(endpoint: string, body: any, includeAuth = false): Promise<any> {
    // Throttle according to endpoint rate limits
    await this.throttle(endpoint);
    const url = `https://apiconnect.angelone.in${endpoint}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: this.buildHeaders(includeAuth),
      body: JSON.stringify(body),
    });

    const data = await res.json().catch(() => null);
    return data;
  }

  /**
   * Simple token-bucket per-endpoint rate limiter (requests per second)
   * Uses approximate RPS limits from Angel One documentation.
   */
  private rateLimitConfig: Record<string, number> = {
    '/rest/auth/angelbroking/user/v1/loginByPassword': 1,
    '/rest/auth/angelbroking/jwt/v1//generateTokens': 1,
    '/rest/secure/angelbroking/user/v1/getProfile': 3,
    '/rest/secure/angelbroking/user/v1/logout': 1,
    '/rest/secure/angelbroking/user/v1/getRMS': 2,
    '/rest/secure/angelbroking/order/v1/placeOrder': 9,
    '/rest/secure/angelbroking/order/v1/modifyOrder': 9,
    '/rest/secure/angelbroking/order/v1/cancelOrder': 9,
    '/rest/secure/angelbroking/order/v1/getOrderBook': 1,
    '/rest/secure/angelbroking/order/v1/getLtpData': 10,
    '/rest/secure/angelbroking/order/v1/getPosition': 1,
    '/rest/secure/angelbroking/order/v1/getTradeBook': 1,
    '/rest/secure/angelbroking/order/v1/convertPosition': 10,
    '/rest/secure/angelbroking/order/v1/searchScrip': 1,
    '/rest/secure/angelbroking/order/v1/details/': 10,
    '/rest/secure/angelbroking/portfolio/v1/getHolding': 1,
    '/rest/secure/angelbroking/portfolio/v1/getAllHolding': 1,
    '/rest/secure/angelbroking/market/v1/quote': 10,
    '/rest/secure/angelbroking/margin/v1/batch': 10,
    '/rest/secure/angelbroking/gtt/v1/createRule': 9,
    '/rest/secure/angelbroking/gtt/v1/modifyRule': 9,
    '/rest/secure/angelbroking/gtt/v1/cancelRule': 9,
    '/rest/secure/angelbroking/gtt/v1/ruleDetails': 10,
    '/rest/secure/angelbroking/gtt/v1/ruleList': 10,
    '/rest/secure/angelbroking/historical/v1/getCandleData': 3,
    '/rest/secure/angelbroking/marketData/v1/optionGreek': 1,
  };

  private rateState = new Map<string, { tokens: number; lastRefill: number; rate: number; capacity: number }>();

  private getRateKey(endpoint: string): string {
    // Choose the most specific matching key from config
    const keys = Object.keys(this.rateLimitConfig).sort((a, b) => b.length - a.length);
    for (const k of keys) {
      if (k.endsWith('/') && endpoint.startsWith(k)) return k; // prefix match for variable paths
      if (endpoint === k) return k;
      if (!k.endsWith('/') && endpoint.startsWith(k)) return k;
    }
    return '/rest/secure/angelbroking/market/v1/quote'; // default bucket
  }

  private async throttle(endpoint: string) {
    const key = this.getRateKey(endpoint);
    const rps = this.rateLimitConfig[key] ?? 10;
    let state = this.rateState.get(key);
    const now = Date.now();
    if (!state) {
      state = { tokens: rps, lastRefill: now, rate: rps, capacity: rps };
      this.rateState.set(key, state);
    }

    // Refill tokens
    const elapsed = (now - state.lastRefill) / 1000;
    if (elapsed > 0) {
      const refill = elapsed * state.rate;
      state.tokens = Math.min(state.capacity, state.tokens + refill);
      state.lastRefill = now;
    }

    if (state.tokens >= 1) {
      state.tokens -= 1;
      this.rateState.set(key, state);
      return;
    }

    // Not enough tokens - compute wait time until one token is available
    const waitMs = Math.ceil(((1 - state.tokens) / state.rate) * 1000);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    return this.throttle(endpoint);
  }

  /**
   * Generate TOTP from secret key
   */
  private generateTOTP(secret: string): string {
    const time = Math.floor(Date.now() / 1000);
    const timeHex = Math.floor(time / 30).toString(16).padStart(16, '0');
    
    // Decode base32 secret
    const decodedSecret = thirtyTwo.decode(secret);
    
    const hmac = crypto.createHmac('sha1', decodedSecret);
    hmac.update(Buffer.from(timeHex, 'hex'));
    const hash = hmac.digest();
    const offset = hash[hash.length - 1] & 0xf;
    const binary =
      ((hash[offset] & 0x7f) << 24) |
      ((hash[offset + 1] & 0xff) << 16) |
      ((hash[offset + 2] & 0xff) << 8) |
      (hash[offset + 3] & 0xff);
    const otp = binary % 1000000;
    return otp.toString().padStart(6, '0');
  }

  /**
   * Authenticate with Angel One
   */
  async authenticate(): Promise<void> {
    const creds = this.credentials || {
      apiKey: config.angelOne.apiKey,
      clientId: config.angelOne.clientId,
      password: config.angelOne.password,
      totpSecret: config.angelOne.totpSecret,
    };

    if (!creds.clientId || !creds.password || !creds.totpSecret) {
      throw new Error('Angel One credentials not configured');
    }

    try {
      const totp = this.generateTOTP(creds.totpSecret);

      // Use documented login endpoint to ensure required headers are sent
      const loginResponse = await this.post(
        '/rest/auth/angelbroking/user/v1/loginByPassword',
        {
          clientcode: creds.clientId,
          password: creds.password,
          totp,
          state: 'sdk',
        },
        false,
      );

      if (loginResponse && loginResponse.status && loginResponse.data) {
        this.authToken = loginResponse.data.jwtToken;
        this.feedToken = loginResponse.data.feedToken;
        this.refreshToken = loginResponse.data.refreshToken;
        this.isAuthenticated = true;

        // Optionally inform SmartAPI SDK about tokens (if SDK uses them)
        try {
          if (this.smartApi && typeof (this.smartApi as any).setAccessToken === 'function') {
            (this.smartApi as any).setAccessToken(this.authToken);
          }
        } catch (e) {
          // ignore if SDK doesn't expose setter
        }
      } else {
        // If Angel One blocks password login, try MPIN flow
        const msg = String(loginResponse?.message || loginResponse?.data?.message || '');
        if (msg.includes('LoginbyPassword is not allowed') || msg.toLowerCase().includes('loginbypassword is not allowed')) {
          try {
            const mpinResp = await this.loginByMPIN(creds);
            if (mpinResp && mpinResp.status && mpinResp.data) {
              this.authToken = mpinResp.data.jwtToken;
              this.feedToken = mpinResp.data.feedToken;
              this.refreshToken = mpinResp.data.refreshToken;
              this.isAuthenticated = true;
              try {
                if (this.smartApi && typeof (this.smartApi as any).setAccessToken === 'function') {
                  (this.smartApi as any).setAccessToken(this.authToken);
                }
              } catch (e) {
                // ignore
              }
              return;
            }
          } catch (mpErr) {
            // fall through to raise original error
          }
        }

        const errCode = loginResponse?.errorcode || loginResponse?.data?.errorcode;
        const friendly = mapErrorCode(errCode, loginResponse?.message || 'Authentication failed');
        throw new Error(`Authentication failed: ${friendly}`);
      }
    } catch (error) {
      this.isAuthenticated = false;
      throw new Error(
        `Angel One authentication failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  /**
   * Try MPIN-based login. Uses credentials.password as MPIN when provided.
   */
  private async loginByMPIN(creds: { clientId: string; password: string; totpSecret: string }): Promise<any> {
    const totp = this.generateTOTP(creds.totpSecret);
    const body = {
      clientcode: creds.clientId,
      mpin: creds.password,
      totp,
      state: 'sdk',
    };

    // Try known endpoint variants
    const endpoints = [
      '/rest/auth/angelbroking/user/v1/loginByMPIN',
      '/rest/auth/angelbroking/user/v1/loginByMpin',
    ];

    for (const ep of endpoints) {
      try {
        const resp = await this.post(ep, body, false);
        if (resp && resp.status && resp.data) return resp;
      } catch (err) {
        // try next
      }
    }

    throw new Error('MPIN login failed');
  }

  /**
   * Login method (alias for authenticate for interface compatibility)
   */
  async login(): Promise<LoginResponse> {
    await this.authenticate();
    return {
      sessionToken: this.authToken || '',
      feedToken: this.feedToken || '',
    };
  }

  /**
   * Get user profile information
   */
  async getUserProfile(): Promise<{ name: string; email?: string; clientId: string }> {
    console.log('🔐 Ensuring authentication for profile fetch...');
    await this.ensureAuthenticated();
    console.log('✅ Authentication successful, fetching profile...');

    try {
      console.log('📡 Calling SmartAPI getProfile()...');
      const response = await this.smartApi.getProfile();
      console.log('📡 SmartAPI response received:', {
        status: response.status,
        hasData: !!response.data,
        message: response.message,
      });

      if (response.status && response.data) {
        let profileData: any = response.data;
        if (Array.isArray(profileData) && profileData.length > 0) {
          profileData = profileData[0];
        }

        const possibleNames = [
          profileData?.name,
          profileData?.clientname,
          profileData?.clientName,
          profileData?.fullname,
          profileData?.displayname,
          profileData?.username,
          profileData?.firstname,
          profileData?.lastname,
          profileData?.accountname,
          profileData?.holdername,
          profileData?.client_name,
          profileData?.full_name,
          profileData?.display_name,
          profileData?.user_name,
          profileData?.first_name,
          profileData?.last_name,
          profileData?.account_name,
          profileData?.holder_name,
        ].filter(Boolean);

        if (profileData && profileData.user) {
          possibleNames.push(
            profileData.user.name,
            profileData.user.clientname,
            profileData.user.fullname,
            profileData.user.displayname
          );
        }

        const result = {
          name: possibleNames[0] || 'Unknown',
          email: profileData?.email || profileData?.emailid,
          clientId:
            profileData?.clientcode || profileData?.clientid || profileData?.client_id || this.credentials?.clientId || config.angelOne.clientId,
        };

        console.log('✅ Profile parsed successfully:', result);
        return result;
      } else {
        throw new Error(`Failed to fetch profile: ${response.message || 'Unknown error'}`);
      }
    } catch (error) {
      throw new Error(
        `Failed to get user profile: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  /**
   * Ensure we're authenticated before making API calls
   */
  private async ensureAuthenticated(): Promise<void> {
    if (!this.isAuthenticated) {
      await this.authenticate();
    }
  }

  /**
   * Map our order params to Angel One format
   */
  private mapToAngelOneOrder(params: PlaceOrderParams) {
    return {
      variety: 'NORMAL',
      tradingsymbol: params.symbol,
      symboltoken: '', // Will need to get this from symbol lookup
      transactiontype: params.side === OrderSide.BUY ? 'BUY' : 'SELL',
      exchange: 'NSE',
      ordertype: params.orderType === OrderType.MARKET ? 'MARKET' : 'LIMIT',
      producttype: params.productType === ProductType.INTRADAY ? 'INTRADAY' : 'DELIVERY',
      duration: 'DAY',
      price: params.price?.toString() || '0',
      quantity: params.quantity.toString(),
    };
  }

  /**
   * Place an order
   */
  async placeOrder(params: PlaceOrderParams): Promise<OrderResponse> {
    await this.ensureAuthenticated();

    try {
      // Use exchange from params, fallback to auto-detection for backward compatibility
      let exchange = params.exchange || 'NSE';
      if (!params.exchange) {
        // Auto-detect exchange based on symbol pattern (backward compatibility)
        const isOption = /\d+(CE|PE)$/i.test(params.symbol);
        const isFuture = /FUT$/i.test(params.symbol);
        exchange = (isOption || isFuture) ? 'NFO' : 'NSE';
        console.log('[DEBUG] Auto-detected exchange:', exchange, 'for symbol:', params.symbol);
      }

      // Resolve symbol token and canonical tradingsymbol
      const resolved = await this.resolveSymbol(params.symbol, exchange);
      console.log('[DEBUG] Resolved symbol:', resolved, 'from symbol:', params.symbol, 'exchange:', exchange);

      const payload: any = {
        variety: 'NORMAL',
        tradingsymbol: resolved.tradingsymbol || params.symbol,
        symboltoken: resolved.token,
        transactiontype: params.side === OrderSide.BUY ? 'BUY' : 'SELL',
        exchange: exchange,
        ordertype: params.orderType === OrderType.MARKET ? 'MARKET' : 'LIMIT',
        producttype:
          params.productType === ProductType.INTRADAY
            ? 'INTRADAY'
            : params.productType === ProductType.DELIVERY
            ? 'DELIVERY'
            : 'MARGIN',
        duration: 'DAY',
        price: params.price !== undefined ? String(params.price) : '0',
        quantity: String(params.quantity),
        scripconsent: params.productType === ProductType.DELIVERY ? 'yes' : undefined,
      };

      console.log('[DEBUG] Place order payload:', JSON.stringify(payload, null, 2));
      const response = await this.post('/rest/secure/angelbroking/order/v1/placeOrder', payload, true);
      console.log('[DEBUG] Place order response:', JSON.stringify(response, null, 2));

      if (response && response.status && response.data) {
        return {
          orderId: response.data.orderid || response.data.uniqueorderid || '',
          status: response.message || 'PLACED',
          message: response.message || 'Order placed successfully',
          price: undefined,
        };
      }

      const errCode = response?.errorcode || response?.data?.errorcode;
      const friendly = mapErrorCode(errCode, response?.message || 'Order placement failed');
      throw new Error(friendly);
    } catch (error) {
      throw new Error(`Failed to place order: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Get last traded price (numeric) for a symbol
   */
  async getLTP(symbol: string, exchange: string = 'NSE'): Promise<number> {
    await this.ensureAuthenticated();

    try {
      // Resolve symbol first to get token and trading symbol
      const resolved = await this.resolveSymbol(symbol, exchange);
      console.log('[DEBUG] getLTP resolved symbol:', resolved, 'for symbol:', symbol, 'exchange:', exchange);

      // Use the getLtpData REST endpoint with proper exchange parameter
      const body = {
        exchange: exchange,
        tradingsymbol: resolved.tradingsymbol,
        symboltoken: resolved.token,
      };

      const response = await this.post('/rest/secure/angelbroking/order/v1/getLtpData', body, true);
      console.log('[DEBUG] getLTP response:', JSON.stringify(response, null, 2));

      if (response && response.status && response.data) {
        const ltpVal = response.data.ltp || response.data.lastPrice || response.data.last_traded_price || response.data.price;
        const ltp = parseFloat(String(ltpVal || '0'));
        console.log('[DEBUG] getLTP parsed value:', ltp);
        return ltp;
      }

      throw new Error(`Failed to get LTP: ${response?.message || 'Invalid response'}`);
    } catch (error) {
      throw new Error(
        `Failed to get LTP for ${symbol}: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  /**
   * Create a GTT rule
   */
  async createGttRule(rule: {
    tradingsymbol: string;
    symboltoken: string;
    exchange: string;
    transactiontype: 'BUY' | 'SELL';
    producttype: 'DELIVERY' | 'MARGIN';
    price: string | number;
    qty: string | number;
    triggerprice: string | number;
    disclosedqty?: string | number;
  }): Promise<{ id: string }> {
    // Validate exchange and product type
    const exch = rule.exchange?.toUpperCase();
    if (!['NSE', 'BSE'].includes(exch)) {
      throw new Error('Invalid exchange. Supported exchanges: NSE, BSE');
    }

    const prod = String(rule.producttype).toUpperCase();
    if (!['DELIVERY', 'MARGIN'].includes(prod)) {
      throw new Error('Invalid product type. Supported: DELIVERY, MARGIN');
    }

    const payload = {
      tradingsymbol: rule.tradingsymbol,
      symboltoken: rule.symboltoken,
      exchange: exch,
      transactiontype: rule.transactiontype,
      producttype: prod,
      price: String(rule.price),
      qty: String(rule.qty),
      triggerprice: String(rule.triggerprice),
      disclosedqty: rule.disclosedqty !== undefined ? String(rule.disclosedqty) : undefined,
    };

    const response = await this.post('/rest/secure/angelbroking/gtt/v1/createRule', payload, true);

    if (response && response.status && response.data && response.data.id) {
      return { id: String(response.data.id) };
    }

    const errCode = response?.errorcode || response?.data?.errorcode;
    const friendly = mapErrorCode(errCode, response?.message || 'Create GTT failed');
    throw new Error(friendly);
  }

  /**
   * Modify an existing GTT rule
   */
  async modifyGttRule(rule: {
    id: string;
    symboltoken: string;
    exchange: string;
    price: string | number;
    qty: string | number;
    triggerprice: string | number;
    disclosedqty?: string | number;
  }): Promise<{ id: string }> {
    const exch = rule.exchange?.toUpperCase();
    if (!['NSE', 'BSE'].includes(exch)) {
      throw new Error('Invalid exchange. Supported exchanges: NSE, BSE');
    }

    const payload = {
      id: rule.id,
      symboltoken: rule.symboltoken,
      exchange: exch,
      price: String(rule.price),
      qty: String(rule.qty),
      triggerprice: String(rule.triggerprice),
      disclosedqty: rule.disclosedqty !== undefined ? String(rule.disclosedqty) : undefined,
    };

    const response = await this.post('/rest/secure/angelbroking/gtt/v1/modifyRule', payload, true);

    if (response && response.status && response.data && response.data.id) {
      return { id: String(response.data.id) };
    }

    const errCode = response?.errorcode || response?.data?.errorcode;
    const friendly = mapErrorCode(errCode, response?.message || 'Modify GTT failed');
    throw new Error(friendly);
  }

  /**
   * Cancel a GTT rule
   */
  async cancelGttRule(payload: { id: string; symboltoken: string; exchange: string }): Promise<{ id: string }>
  {
    const exch = payload.exchange?.toUpperCase();
    if (!['NSE', 'BSE'].includes(exch)) {
      throw new Error('Invalid exchange. Supported exchanges: NSE, BSE');
    }

    const body = {
      id: payload.id,
      symboltoken: payload.symboltoken,
      exchange: exch,
    };

    const response = await this.post('/rest/secure/angelbroking/gtt/v1/cancelRule', body, true);

    if (response && response.status && response.data && response.data.id) {
      return { id: String(response.data.id) };
    }

    const errCode = response?.errorcode || response?.data?.errorcode;
    const friendly = mapErrorCode(errCode, response?.message || 'Cancel GTT failed');
    throw new Error(friendly);
  }

  /**
   * Get GTT rule details
   */
  async getGttRuleDetails(id: string): Promise<any> {
    const response = await this.post('/rest/secure/angelbroking/gtt/v1/ruleDetails', { id }, true);

    if (response && response.status && response.data) {
      return response.data;
    }

    const errCode = response?.errorcode || response?.data?.errorcode;
    const friendly = mapErrorCode(errCode, response?.message || 'Get GTT rule details failed');
    throw new Error(friendly);
  }

  /**
   * List GTT rules
   */
  async listGttRules(params: { status: string[]; page?: number; count?: number }): Promise<any> {
    const payload = {
      status: params.status,
      page: params.page || 1,
      count: params.count || 50,
    };

    const response = await this.post('/rest/secure/angelbroking/gtt/v1/ruleList', payload, true);

    if (response && response.status && response.data) {
      return response.data;
    }

    const errCode = response?.errorcode || response?.data?.errorcode;
    const friendly = mapErrorCode(errCode, response?.message || 'List GTT rules failed');
    throw new Error(friendly);
  }

  /**
   * Resolve a trading symbol to Angel One's symbol token and canonical tradingsymbol.
   * Priority: 1) Contract master file, 2) SDK search, 3) REST search endpoint
   */
  private async resolveSymbol(symbol: string, exchange: string = 'NSE'): Promise<{ token: string; tradingsymbol: string }> {
    // Quick map for common synonyms
    const quickMap: Record<string, { token: string; tradingsymbol: string }> = {
      NIFTY: { token: '99926000', tradingsymbol: 'NIFTY50' },
      NIFTY50: { token: '99926000', tradingsymbol: 'NIFTY50' },
      BANKNIFTY: { token: '99926009', tradingsymbol: 'BANKNIFTY' },
      RELIANCE: { token: '2885', tradingsymbol: 'RELIANCE' },
      TCS: { token: '11536', tradingsymbol: 'TCS' },
      INFY: { token: '1594', tradingsymbol: 'INFY' },
    };

    if (quickMap[symbol]) return quickMap[symbol];

    // DISABLED: Contract master file (MCX only, no NIFTY/BANKNIFTY options)
    // Need to download proper NSE/NFO contract master from Angel One
    // Try contract master file first (most reliable)
    // try {
    //   const fs = await import('fs');
    //   const path = await import('path');
    //   const contractMasterPath = path.resolve(process.cwd(), 'data', 'angel-one-contract-master.json');
    //   
    //   if (fs.existsSync(contractMasterPath)) {
    //     const data = fs.readFileSync(contractMasterPath, 'utf8');
    //     const instruments = JSON.parse(data);
    //     
    //     // Try to find exact match first (case-insensitive for options)
    //     const match = instruments.find((inst: any) => 
    //       inst.symbol?.toUpperCase() === symbol.toUpperCase() ||
    //       inst.tradingsymbol?.toUpperCase() === symbol.toUpperCase()
    //     );
    //     
    //     if (match) {
    //       return {
    //         token: String(match.token || match.symboltoken || '0'),
    //         tradingsymbol: String(match.tradingsymbol || match.symbol || symbol),
    //       };
    //     }
    //   }
    // } catch (e) {
    //   // Silently fall through to other methods
    // }

    // Try SDK search if available
    try {
      const sdk: any = this.smartApi as any;
      console.log('[DEBUG] SDK search for symbol:', symbol, 'exchange:', exchange, 'Has SDK:', !!sdk, 'Has searchScrip:', !!(sdk?.searchScrip || sdk?.searchScrips));
      if (sdk && (sdk.searchScrip || sdk.searchScrips)) {
        const fn = sdk.searchScrip || sdk.searchScrips;
        const resp = await fn.call(sdk, exchange, symbol);
        console.log('[DEBUG] SDK response:', JSON.stringify(resp, null, 2));
        if (resp && resp.status && resp.data && Array.isArray(resp.data) && resp.data.length > 0) {
          const first = resp.data[0];
          const token = first.symboltoken || first.token || first.tokenNo || String(first.id || first.token || '0');
          const tradingsymbol = first.tradingsymbol || first.symbol || symbol;
          console.log('[DEBUG] SDK resolved:', { token, tradingsymbol });
          return { token: String(token), tradingsymbol: String(tradingsymbol) };
        }
        console.log('[DEBUG] SDK response did not match criteria');
      }
    } catch (e) {
      console.log('[DEBUG] SDK search error:', e);
      // ignore and fall through to REST search
    }

    // Fallback: use REST search endpoint (requires auth)
    try {
      const body = { exchange: exchange, searchscrip: symbol };
      console.log('[DEBUG] REST search with body:', body);
      const response = await this.post('/rest/secure/angelbroking/order/v1/searchScrip', body, true);
      console.log('[DEBUG] REST search response:', JSON.stringify(response, null, 2));
      if (response && response.status && response.data && Array.isArray(response.data) && response.data.length > 0) {
        const first = response.data[0];
        const token = first.symboltoken || first.token || first.tokenNo || String(first.id || '0');
        const tradingsymbol = first.tradingsymbol || first.symbol || symbol;
        console.log('[DEBUG] REST resolved:', { token, tradingsymbol });
        return { token: String(token), tradingsymbol: String(tradingsymbol) };
      }
      console.log('[DEBUG] REST response did not match criteria');
    } catch (e) {
      console.log('[DEBUG] REST search error:', e);
      // ignore
    }

    // Last resort: return placeholder token 0 and raw symbol
    console.log('[DEBUG] Returning fallback token=0 for symbol:', symbol);
    return { token: '0', tradingsymbol: symbol };
  }

  /**
   * Cancel an order
   */
  async cancelOrder(orderId: string): Promise<void> {
    await this.ensureAuthenticated();

    try {
      const payload = {
        variety: 'NORMAL',
        orderid: orderId,
      };

      const response = await this.post('/rest/secure/angelbroking/order/v1/cancelOrder', payload, true);

      if (!(response && response.status)) {
        const errCode = response?.errorcode || response?.data?.errorcode;
        const friendly = mapErrorCode(errCode, response?.message || 'Order cancel failed');
        throw new Error(friendly);
      }
    } catch (error) {
      throw new Error(`Failed to cancel order: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Exit an existing order (full or partial)
   */
  async exitOrder(params: ExitOrderParams): Promise<OrderResponse> {
    await this.ensureAuthenticated();

    try {
      // For Angel One, exit order typically means placing an opposite order
      // or modifying existing order. For simplicity, we'll place an opposite order
      const exitSide = params.side === 'BUY' ? 'SELL' : 'BUY';

      const orderParams = {
        symbol: params.symbol,
        quantity: params.quantity,
        side: exitSide as OrderSide,
        orderType: 'MARKET' as OrderType,
        productType: 'INTRADAY' as ProductType,
        exchange: params.exchange,
      };

      return await this.placeOrder(orderParams);
    } catch (error) {
      throw new Error(
        `Failed to exit order: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  /**
   * Get order status
   */
  async getOrderStatus(orderId: string): Promise<OrderResponse> {
    await this.ensureAuthenticated();

    try {
      const resp = await fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/order/v1/getOrderBook', {
        method: 'GET',
        headers: this.buildHeaders(true),
      });

      const response: any = await resp.json().catch(() => null);

      if (response && response.status && response.data) {
        const order = (response.data || []).find(
          (o: any) => String(o.orderid) === String(orderId) || String(o.uniqueorderid) === String(orderId),
        );

        if (!order) {
          throw new Error(`Order ${orderId} not found`);
        }

        return {
          orderId: order.orderid || order.uniqueorderid,
          status: order.status || order.orderstatus,
          message: order.text || '',
          price: order.averageprice ? parseFloat(order.averageprice) : undefined,
        };
      }

      throw new Error(`Failed to fetch order status: ${response?.message || 'Unknown error'}`);
    } catch (error) {
      throw new Error(
        `Failed to get order status: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  /**
   * Modify an existing order
   */
  async modifyOrder(payload: {
    variety?: string;
    orderid: string;
    ordertype?: string;
    producttype?: string;
    duration?: string;
    price?: string | number;
    quantity?: string | number;
    tradingsymbol?: string;
    symboltoken?: string;
    exchange?: string;
  }): Promise<{ orderid: string }> {
    await this.ensureAuthenticated();

    const body = {
      variety: payload.variety || 'NORMAL',
      orderid: payload.orderid,
      ordertype: payload.ordertype,
      producttype: payload.producttype,
      duration: payload.duration,
      price: payload.price !== undefined ? String(payload.price) : undefined,
      quantity: payload.quantity !== undefined ? String(payload.quantity) : undefined,
      tradingsymbol: payload.tradingsymbol,
      symboltoken: payload.symboltoken,
      exchange: payload.exchange,
    };

    const response = await this.post('/rest/secure/angelbroking/order/v1/modifyOrder', body, true);

    if (response && response.status && response.data) {
      return { orderid: response.data.orderid || response.data.uniqueorderid };
    }

    const errCode = response?.errorcode || response?.data?.errorcode;
    const friendly = mapErrorCode(errCode, response?.message || 'Modify order failed');
    throw new Error(friendly);
  }

  /**
   * Get order book
   */
  async getOrderBook(): Promise<any[]> {
    await this.ensureAuthenticated();

    const resp = await fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/order/v1/getOrderBook', {
      method: 'GET',
      headers: this.buildHeaders(true),
    });

    const response: any = await resp.json().catch(() => null);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get order book failed'));
  }

  /**
   * Get trade book
   */
  async getTradeBook(): Promise<any[]> {
    await this.ensureAuthenticated();

    const resp = await fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/order/v1/getTradeBook', {
      method: 'GET',
      headers: this.buildHeaders(true),
    });

    const response: any = await resp.json().catch(() => null);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get trade book failed'));
  }

  /**
   * Get individual order details by unique order id
   */
  async getOrderDetails(uniqueOrderId: string): Promise<any> {
    await this.ensureAuthenticated();
    const url = `https://apiconnect.angelone.in/rest/secure/angelbroking/order/v1/details/${encodeURIComponent(uniqueOrderId)}`;
    const resp = await fetch(url, { method: 'GET', headers: this.buildHeaders(true) });
    const response: any = await resp.json().catch(() => null);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get order details failed'));
  }

  /**
   * Get LTP data for a symbol (REST)
   */
  async getLtpData(exchange: string, tradingsymbol: string, symboltoken?: string): Promise<any> {
    await this.ensureAuthenticated();
    const body = { exchange, tradingsymbol, symboltoken };
    const response = await this.post('/rest/secure/angelbroking/order/v1/getLtpData', body, true);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get LTP data failed'));
  }

  /**
   * Portfolio: Get holding
   */
  async getHolding(): Promise<any> {
    await this.ensureAuthenticated();
    const resp = await fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/portfolio/v1/getHolding', {
      method: 'GET',
      headers: this.buildHeaders(true),
    });
    const response: any = await resp.json().catch(() => null);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get holding failed'));
  }

  /**
   * Portfolio: Get all holdings
   */
  async getAllHolding(): Promise<any> {
    await this.ensureAuthenticated();
    const resp = await fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/portfolio/v1/getAllHolding', {
      method: 'GET',
      headers: this.buildHeaders(true),
    });
    const response: any = await resp.json().catch(() => null);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get all holding failed'));
  }

  /**
   * Positions: Get position (net/day)
   */
  async getPosition(): Promise<any> {
    await this.ensureAuthenticated();
    const resp = await fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/order/v1/getPosition', {
      method: 'GET',
      headers: this.buildHeaders(true),
    });
    const response: any = await resp.json().catch(() => null);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get position failed'));
  }

  /**
   * Convert position
   */
  async convertPosition(payload: any): Promise<any> {
    await this.ensureAuthenticated();
    const response = await this.post('/rest/secure/angelbroking/order/v1/convertPosition', payload, true);
    if (response && response.status) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Convert position failed'));
  }

  /**
   * EDIS: Verify DIS (CDSL authorization) for selling holdings
   * POST /rest/secure/angelbroking/edis/v1/verifyDis
   */
  async verifyDis(isin: string, quantity: string | number): Promise<any> {
    await this.ensureAuthenticated();
    const body = { isin: String(isin), quantity: String(quantity) };
    const response = await this.post('/rest/secure/angelbroking/edis/v1/verifyDis', body, true);
    if (response && typeof response.status !== 'undefined') {
      // return raw response.data (may be null) so caller can render form or handle already-registered case
      if (response.status && response.data) return response.data;
      const errCode = response?.errorcode || response?.data?.errorcode;
      throw new Error(mapErrorCode(errCode, response?.message || 'EDIS verify failed'));
    }
    throw new Error('EDIS verify failed: invalid response');
  }

  /**
   * EDIS: Generate TPIN (returns form data to open CDSL page)
   * POST /rest/secure/angelbroking/edis/v1/generateTPIN
   */
  async generateTPIN(payload: { dpId: string; ReqId: string; boid: string; pan: string }): Promise<any> {
    await this.ensureAuthenticated();
    const body = {
      dpId: String(payload.dpId),
      ReqId: String(payload.ReqId),
      boid: String(payload.boid),
      pan: String(payload.pan),
    };

    const response = await this.post('/rest/secure/angelbroking/edis/v1/generateTPIN', body, true);
    if (response && response.status) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Generate TPIN failed'));
  }

  /**
   * EDIS: Get transaction status for a ReqId
   * POST /rest/secure/angelbroking/edis/v1/getTranStatus
   */
  async getTranStatus(ReqId: string): Promise<any> {
    await this.ensureAuthenticated();
    const body = { ReqId: String(ReqId) };
    const response = await this.post('/rest/secure/angelbroking/edis/v1/getTranStatus', body, true);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get transaction status failed'));
  }

  /**
   * Estimate brokerage charges for a set of orders
   * Calls: POST /rest/secure/angelbroking/brokerage/v1/estimateCharges
   */
  async estimateCharges(payload: {
    orders: Array<{
      product_type: string;
      transaction_type: string;
      quantity: string | number;
      price: string | number;
      exchange: string;
      symbol_name: string;
      token: string;
    }>;
  }): Promise<any> {
    await this.ensureAuthenticated();

    if (!payload || !Array.isArray(payload.orders) || payload.orders.length === 0) {
      throw new Error('Invalid payload: orders array is required');
    }

    // Normalize orders to strings as API expects
    const body = {
      orders: payload.orders.map((o) => ({
        product_type: String(o.product_type),
        transaction_type: String(o.transaction_type),
        quantity: String(o.quantity),
        price: String(o.price),
        exchange: String(o.exchange),
        symbol_name: String(o.symbol_name),
        token: String(o.token),
      })),
    };

    const response = await this.post('/rest/secure/angelbroking/brokerage/v1/estimateCharges', body, true);

    if (response && response.status && response.data) {
      return response.data;
    }

    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Estimate charges failed'));
  }

  /**
   * Margin Calculator - batch
   * POST /rest/secure/angelbroking/margin/v1/batch
   * Accepts up to 50 positions per request.
   */
  async calculateMarginBatch(payload: {
    positions: Array<{
      exchange: string;
      qty: number | string;
      price: number | string;
      productType: string;
      token: string;
      tradeType: string;
      orderType?: string;
    }>;
  }): Promise<any> {
    await this.ensureAuthenticated();

    if (!payload || !Array.isArray(payload.positions) || payload.positions.length === 0) {
      throw new Error('Invalid payload: positions array is required');
    }

    if (payload.positions.length > 50) {
      throw new Error('Margin batch supports up to 50 positions per request');
    }

    const body = {
      positions: payload.positions.map((p) => ({
        exchange: String(p.exchange),
        qty: Number(p.qty),
        price: Number(p.price),
        productType: String(p.productType),
        token: String(p.token),
        tradeType: String(p.tradeType),
        orderType: p.orderType ? String(p.orderType) : 'LIMIT',
      })),
    };

    const response = await this.post('/rest/secure/angelbroking/margin/v1/batch', body, true);

    if (response && response.status && response.data) {
      return response.data;
    }

    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Margin calculation failed'));
  }

  /**
   * Live Market Data (quote)
   * POST /rest/secure/angelbroking/market/v1/quote/
   * mode: 'LTP' | 'OHLC' | 'FULL'
   * exchangeTokens: { [exchange: string]: string[] }
   */
  async getMarketQuote(params: { mode: 'LTP' | 'OHLC' | 'FULL'; exchangeTokens: Record<string, string[]> }): Promise<any> {
    await this.ensureAuthenticated();

    const mode = String(params.mode || 'LTP').toUpperCase();
    if (!['LTP', 'OHLC', 'FULL'].includes(mode)) {
      throw new Error('Invalid mode. Supported: LTP, OHLC, FULL');
    }

    const exchangeTokens = params.exchangeTokens || {};
    const tokenCount = Object.values(exchangeTokens).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
    if (tokenCount === 0) {
      throw new Error('exchangeTokens must contain at least one token');
    }
    if (tokenCount > 50) {
      throw new Error('Market quote supports up to 50 tokens per request');
    }

    const body = {
      mode,
      exchangeTokens,
    };

    const response = await this.post('/rest/secure/angelbroking/market/v1/quote/', body, true);

    // Response shape: { status: true, message, data: { fetched: [], unfetched: [] } }
    if (response && (response.status === true || response.status)) {
      return response.data || response;
    }

    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Market quote failed'));
  }

  /**
   * Option Greeks
   * POST /rest/secure/angelbroking/marketData/v1/optionGreek
   * body: { name: string, expirydate: string }
   */
  async getOptionGreeks(payload: { name: string; expirydate: string }): Promise<any> {
    await this.ensureAuthenticated();
    if (!payload || !payload.name || !payload.expirydate) {
      throw new Error('Invalid payload: name and expirydate are required');
    }

    const body = { name: String(payload.name), expirydate: String(payload.expirydate) };
    const response = await this.post('/rest/secure/angelbroking/marketData/v1/optionGreek', body, true);

    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Option Greeks fetch failed'));
  }

  /**
   * Top Gainers / Losers
   * POST /rest/secure/angelbroking/marketData/v1/gainersLosers
   * body: { datatype: string, expirytype: string }
   */
  async getGainersLosers(payload: { datatype: string; expirytype: string }): Promise<any> {
    await this.ensureAuthenticated();
    if (!payload || !payload.datatype || !payload.expirytype) {
      throw new Error('Invalid payload: datatype and expirytype are required');
    }

    const body = { datatype: String(payload.datatype), expirytype: String(payload.expirytype) };
    const response = await this.post('/rest/secure/angelbroking/marketData/v1/gainersLosers', body, true);

    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Gainers/Losers fetch failed'));
  }

  /**
   * Put-Call Ratio (PCR)
   * GET /rest/secure/angelbroking/marketData/v1/putCallRatio
   */
  async getPutCallRatio(): Promise<any> {
    await this.ensureAuthenticated();
    const url = 'https://apiconnect.angelone.in/rest/secure/angelbroking/marketData/v1/putCallRatio';
    const resp = await fetch(url, { method: 'GET', headers: this.buildHeaders(true) });
    const response: any = await resp.json().catch(() => null);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Put-Call Ratio fetch failed'));
  }

  /**
   * OI Buildup
   * POST /rest/secure/angelbroking/marketData/v1/OIBuildup
   * body: { expirytype: string, datatype: string }
   */
  async getOIBuildup(payload: { expirytype: string; datatype: string }): Promise<any> {
    await this.ensureAuthenticated();
    if (!payload || !payload.expirytype || !payload.datatype) {
      throw new Error('Invalid payload: expirytype and datatype are required');
    }

    const body = { expirytype: String(payload.expirytype), datatype: String(payload.datatype) };
    const response = await this.post('/rest/secure/angelbroking/marketData/v1/OIBuildup', body, true);

    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'OI Buildup fetch failed'));
  }

  /**
   * Get all open positions
   */
  async getPositions(): Promise<Position[]> {
    await this.ensureAuthenticated();

    try {
      const response = await this.smartApi.getPosition();

      if (response.status) {
        // Angel One returns empty array or positions
        const positions = response.data || [];
        return positions.map((pos: any) => ({
          symbol: pos.tradingsymbol,
          quantity: parseInt(pos.netqty || '0'),
          averagePrice: parseFloat(pos.netprice || '0'),
          currentPrice: parseFloat(pos.ltp || pos.netprice || '0'),
          productType: pos.producttype === 'INTRADAY' ? ProductType.INTRADAY : ProductType.DELIVERY,
        }));
      } else {
        throw new Error(`Failed to fetch positions: ${response.message || 'Unknown error'}`);
      }
    } catch (error) {
      throw new Error(
        `Failed to get positions: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  /**
   * Historical - Candle data
   * POST /rest/secure/angelbroking/historical/v1/getCandleData
   * body: { exchange, symboltoken, interval, fromdate, todate }
   * Returns array of [timestamp, open, high, low, close, volume]
   */
  async getCandleData(payload: { exchange: string; symboltoken: string; interval: string; fromdate: string; todate: string; }): Promise<any> {
    await this.ensureAuthenticated();

    if (!payload || !payload.exchange || !payload.symboltoken || !payload.interval || !payload.fromdate || !payload.todate) {
      throw new Error('Invalid payload: exchange, symboltoken, interval, fromdate and todate are required');
    }

    const body = {
      exchange: String(payload.exchange),
      symboltoken: String(payload.symboltoken),
      interval: String(payload.interval),
      fromdate: String(payload.fromdate),
      todate: String(payload.todate),
    };

    const response = await this.post('/rest/secure/angelbroking/historical/v1/getCandleData', body, true);

    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get candle data failed'));
  }

  /**
   * Historical - OI data
   * POST /rest/secure/angelbroking/historical/v1/getOIData
   * body: { exchange, symboltoken, interval, fromdate, todate }
   * Returns array of { time, oi }
   */
  async getOIData(payload: { exchange: string; symboltoken: string; interval: string; fromdate: string; todate: string; }): Promise<any> {
    await this.ensureAuthenticated();

    if (!payload || !payload.exchange || !payload.symboltoken || !payload.interval || !payload.fromdate || !payload.todate) {
      throw new Error('Invalid payload: exchange, symboltoken, interval, fromdate and todate are required');
    }

    const body = {
      exchange: String(payload.exchange),
      symboltoken: String(payload.symboltoken),
      interval: String(payload.interval),
      fromdate: String(payload.fromdate),
      todate: String(payload.todate),
    };

    const response = await this.post('/rest/secure/angelbroking/historical/v1/getOIData', body, true);

    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get OI data failed'));
  }

  /**
   * Fetch Scrip Master (instrument list) - public gzipped JSON/CSV URL
   */
  async fetchScripMaster(): Promise<any> {
    const url = 'https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json';
    try {
      const resp = await fetch(url, { method: 'GET' });
      const data = await resp.json().catch(() => null);
      if (data) return data;
      throw new Error('Failed to fetch scrip master');
    } catch (err) {
      throw new Error(`Failed to fetch scrip master: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Fetch LTP data for one or more instruments (order-service path)
   * POST /order-service/rest/secure/angelbroking/order/v1/getLtpData
   */
  async getLtpData(payload: { exchange: string; tradingsymbol?: string; symboltoken?: string }[]): Promise<any> {
    await this.ensureAuthenticated();
    if (!payload || !Array.isArray(payload) || payload.length === 0) {
      throw new Error('Invalid payload: array of instruments required');
    }

    // The API accepts single or multiple entries depending on path; we will post an array
    const body = { positions: payload.map((p) => ({
      exchange: String(p.exchange),
      tradingsymbol: p.tradingsymbol ? String(p.tradingsymbol) : undefined,
      symboltoken: p.symboltoken ? String(p.symboltoken) : undefined,
    })) };

    const response = await this.post('/order-service/rest/secure/angelbroking/order/v1/getLtpData', body, true);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get LTP data failed'));
  }

  /**
   * NSE intraday scrips allowed for intraday
   */
  async getNseIntraday(): Promise<any> {
    await this.ensureAuthenticated();
    const url = 'https://apiconnect.angelone.in/rest/secure/angelbroking/marketData/v1/nseIntraday';
    const resp = await fetch(url, { method: 'GET', headers: this.buildHeaders(true) });
    const response: any = await resp.json().catch(() => null);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get NSE intraday failed'));
  }

  /**
   * BSE intraday scrips allowed for intraday
   */
  async getBseIntraday(): Promise<any> {
    await this.ensureAuthenticated();
    const url = 'https://apiconnect.angelone.in/rest/secure/angelbroking/marketData/v1/bseIntraday';
    const resp = await fetch(url, { method: 'GET', headers: this.buildHeaders(true) });
    const response: any = await resp.json().catch(() => null);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get BSE intraday failed'));
  }

  /**
   * Cautionary scrips
   * POST /rest/secure/angelbroking/securities/v1/cautionaryScrips
   */
  async getCautionaryScrips(payload: { scripconsent: string } = { scripconsent: 'yes' }): Promise<any> {
    await this.ensureAuthenticated();
    const response = await this.post('/rest/secure/angelbroking/securities/v1/cautionaryScrips', payload, true);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Get cautionary scrips failed'));
  }

  /**
   * Search scrip (single scrip per request)
   * POST /rest/secure/angelbroking/order/v1/searchScrip
   */
  async searchScrip(payload: { exchange: string; searchscrip: string }): Promise<any> {
    await this.ensureAuthenticated();
    if (!payload || !payload.exchange || !payload.searchscrip) {
      throw new Error('Invalid payload: exchange and searchscrip required');
    }
    const body = { exchange: String(payload.exchange), searchscrip: String(payload.searchscrip) };
    const response = await this.post('/rest/secure/angelbroking/order/v1/searchScrip', body, true);
    if (response && response.status && response.data) return response.data;
    const errCode = response?.errorcode || response?.data?.errorcode;
    throw new Error(mapErrorCode(errCode, response?.message || 'Search scrip failed'));
  }

  /**
   * Check if client is authenticated
   */
  isConnected(): boolean {
    return this.isAuthenticated;
  }

  /**
   * Get auth token (for debugging/logging)
   */
  getAuthToken(): string | null {
    return this.authToken;
  }
}
