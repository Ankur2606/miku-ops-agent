# PhonePe payment gateway error codes
[REAL] Source: PhonePe Business developer documentation, Error Codes page.
URL: https://developer.phonepe.com/payment-gateway/error-codes
Public documentation, short factual subset. PhonePe maps UPI response codes to a detailed code, a stage and a source.

HTTP level: 400 bad request (check parameters and body). 401 unauthorized (check API keys or tokens). 404 resource not found. 500 internal error (retry after a delay, contact support if it persists).
Detailed codes: Z9 INSUFFICIENT_BALANCE (customer). ZM INVALID_MPIN (customer). Z6 MPIN_LIMIT_BREACHED (customer). Z7 TXN_FREQ_LIMIT_BREACHED (customer daily limit). Z8 and U03 TXN_LIMIT_BREACHED (limit). B3 ACCOUNT_NOT_ELIGIBLE.
U90, UT, U28, XB and XY are all labelled BANK_TECHNICAL_ISSUE with source ISSUING_BANK. K1 TXN_BLOCKED means the customer's bank declined for security reasons.
Note on conflict between sources: HDFC lists U28 as remitter bank not available, Zerodha lists U28 as PSP not available. Both agree it is a technical, not customer, failure.
