export const BROWSE_PAGE_SIZE = 24

// The inclusive range includes one look-ahead row and stays within int32.
export const BROWSE_MAX_PAGE = Math.floor(0x7fff_ffff / BROWSE_PAGE_SIZE)
