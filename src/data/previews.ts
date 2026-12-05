/** Screenshots exist only for the two live products. Each homepage was
 *  captured at 1280 by 720 CSS pixels, once at one device pixel each and
 *  once at two; `srcSet` lets the browser take the finer one where the
 *  plate is drawn larger than 1280 device pixels. */
export const previews: Record<
  string,
  { image: string; srcSet: string; domain: string; summary: string }
> = {
  '01': {
    image: '/images/aj-motors.webp',
    srcSet: '/images/aj-motors.webp 1280w, /images/aj-motors-2x.webp 2560w',
    domain: 'aj-motors.site',
    summary:
      'A car rental platform connecting a multilingual storefront, real-time bookings, and inventory management.',
  },
  '02': {
    image: '/images/baby-fashion.webp',
    srcSet:
      '/images/baby-fashion.webp 1280w, /images/baby-fashion-2x.webp 2560w',
    domain: 'baby-fashion.site',
    summary:
      'An end-to-end shopping experience, from finding the right outfit to checkout and order tracking.',
  },
}
