# UPI error and response codes (NPCI codes as published by HDFC SmartGateway)
[REAL] Source: HDFC Bank SmartGateway developer docs.
URL: https://smartgateway.hdfc.bank.in/docs/smartgateway-tranportal-integration/docs/tranportal-integration/upi-error-codes
Public integration documentation, a subset kept here as short factual code meanings. Class is the docs' own Technical or Business label.

Business declines (customer or bank decision, retrying the same payment usually fails again):
Z9 insufficient funds in remitter account. ZM invalid MPIN. Z6 number of PIN tries exceeded. AM MPIN not set. 59 and K1 suspected fraud, declined on risk score by remitter. ZI same, by beneficiary.
YE remitting account blocked or frozen. YF beneficiary account blocked or frozen. XH or XI account does not exist. ZH invalid virtual address. ZE transaction not permitted to this VPA by the PSP. ZG VPA restricted by customer.
Z8 per transaction limit exceeded as set by remitting member. Z7 transaction frequency limit exceeded. ZU limit exceeded for the remitting bank. ZX or ZY dormant account (remitter or beneficiary). ZA declined by customer. ZR invalid OTP, ZS OTP expired, ZT OTP tries exceeded. B1 registered mobile number changed or removed. B6 mismatch in payment details.

Technical failures (timeouts and outages, money may be debited and must be reconciled):
UP PSP time-out. UT remitter or issuer unavailable (timeout). BT acquirer or beneficiary unavailable (timeout). U27 no response from PSP. U28 remitter bank not available. U67 debit timeout. U68 credit timeout.
UB internal exception on beneficiary side. IR internal exception on remitter side. Y1 beneficiary core banking offline. XY remitter core banking offline.
XB and XC invalid transaction or no appropriate response code (remitter, beneficiary).
