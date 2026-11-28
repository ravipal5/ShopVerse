
export type Product = {
  id: number
  name: string
  category: string
  price: number
  originalPrice: number
  rating: number
  image: string
}

export const products: Product[] = [
  {
    id: 1,
    name: 'Wireless Headphones',
    category: 'Electronics',
    price: 2499,
    originalPrice: 3999,
    rating: 4.5,
    image: 'https://placehold.co/600x400/e2e8f0/1e3a8a?text=Headphones',
  },
  {
    id: 2,
    name: 'Smart Watch',
    category: 'Electronics',
    price: 3299,
    originalPrice: 4999,
    rating: 4.3,
    image: 'https://placehold.co/600x400/e2e8f0/1e3a8a?text=Smart+Watch',
  },
  {
    id: 3,
    name: 'Everyday Backpack',
    category: 'Accessories',
    price: 1499,
    originalPrice: 2199,
    rating: 4.4,
    image: 'https://placehold.co/600x400/e2e8f0/1e3a8a?text=Backpack',
  },
  {
    id: 4,
    name: 'Running Shoes',
    category: 'Footwear',
    price: 1999,
    originalPrice: 2999,
    rating: 4.6,
    image: 'https://placehold.co/600x400/e2e8f0/1e3a8a?text=Running+Shoes',
  },
]
