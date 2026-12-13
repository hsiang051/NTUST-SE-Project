export const RECIPIENT_NAME_MAX_LENGTH = 100
export const RECIPIENT_PHONE_MIN_LENGTH = 7
export const RECIPIENT_PHONE_MAX_LENGTH = 20
export const RECIPIENT_PHONE_PATTERN = /^[0-9+\-\s()]+$/
export const RECIPIENT_ADDRESS_MAX_LENGTH = 300
export const STORE_CHAIN_MAX_LENGTH = 50
export const STORE_NAME_MAX_LENGTH = 100

export const SHIPPING_METHOD_MAX_LENGTH = 50
export const TRACKING_NUMBER_MAX_LENGTH = 100
export const TRACKING_NUMBER_PATTERN = /^[A-Za-z0-9-]+$/
export const CANCEL_REASON_MAX_LENGTH = 300

export const ORDER_LIST_ROLES = ['buyer', 'seller', 'all'] as const
export const ORDER_PAGE_DEFAULT = 1
export const ORDER_PAGE_SIZE_DEFAULT = 20
export const ORDER_PAGE_SIZE_MAX = 50
