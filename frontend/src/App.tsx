import { useEffect, useState } from "react";
import { getProducts } from "./services/productService";
import type { Product } from "./services/productService";
import Header from "./components/Header";
import ProductCard from "./components/ProductCard";
import { useCart } from "./context/CartContext";


function App() {
  const [products, setProducts] = useState<Product[]>([]);
const [loading, setLoading] = useState(true);
const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [sortBy, setSortBy] = useState('featured')
  const { cart, addToCart, updateQuantity } = useCart();

  useEffect(() => {
  async function loadProducts() {
    try {
      setLoading(true);
      setError("");

      const data = await getProducts();
      setProducts(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load products"
      );
    } finally {
      setLoading(false);
    }
  }

  loadProducts();
}, []);

  const categories = [
    'All',
    ...new Set(products.map((product) => product.category)),
  ]

  const filteredProducts = products.filter((product) => {
    const matchesSearch = product.name
      .toLowerCase()
      .includes(searchTerm.toLowerCase())

    const matchesCategory =
      selectedCategory === 'All' ||
      product.category === selectedCategory

    return matchesSearch && matchesCategory
  })
  
const sortedProducts = [...filteredProducts].sort((a, b) => {
  switch (sortBy) {
    case 'price-low':
      return a.price - b.price
    case 'price-high':
      return b.price - a.price
    case 'rating':
      return b.rating - a.rating
    default:
      return 0
  }
})


  return (
  <div className="min-h-screen bg-slate-50">
    {loading && (
      <p className="px-6 py-4 text-slate-600">
        Loading ShopVerse products...
      </p>
    )}

    {error && (
      <p className="px-6 py-4 text-red-600">
        Error loading products: {error}
      </p>
    )}

    <Header
      searchTerm={searchTerm}
      onSearchChange={setSearchTerm}
    />

     <div className="mx-auto flex max-w-7xl justify-end px-6 pt-4">
  
</div>

      <main className="mx-auto max-w-7xl px-6 py-12">
        <section className="rounded-2xl bg-blue-950 px-8 py-12 text-white md:px-12">
          <p className="font-semibold text-blue-200">
            YOUR NEXT FAVORITE FIND
          </p>

          <h1 className="mt-3 max-w-2xl text-4xl font-bold md:text-5xl">
            Discover products you'll love.
          </h1>

          <p className="mt-4 max-w-xl text-blue-100">
            Explore everyday essentials and shop smarter with personalized
            recommendations.
          </p>
        </section>

        <section id="categories" className="py-12">
          <h2 className="mb-4 text-2xl font-bold text-slate-900">
            Shop by Category
          </h2>

          <div className="mb-8 flex flex-wrap gap-3">
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`rounded-full border px-5 py-2 font-medium transition ${
                  selectedCategory === category
                    ? 'border-blue-900 bg-blue-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-blue-900'
                }`}
              >
                {category}
              </button>
            ))}
          </div>

          <h2 className="text-2xl font-bold text-slate-900">
            Featured Products
          </h2>
          
<div className="mt-4 flex flex-wrap items-center justify-between gap-4">
  <p className="text-slate-600">
    {sortedProducts.length} product(s) found
  </p>

  <label className="flex items-center gap-2 text-sm text-slate-700">
    Sort by:
    <select
      value={sortBy}
      onChange={(event) => setSortBy(event.target.value)}
      className="rounded-lg border border-slate-300 bg-white px-3 py-2"
    >
      <option value="featured">Featured</option>
      <option value="price-low">Price: Low to High</option>
      <option value="price-high">Price: High to Low</option>
      <option value="rating">Highest Rated</option>
    </select>
  </label>
</div>


          <p className="mt-1 text-slate-600">
            {filteredProducts.length} product(s) found
          </p>

          
{loading ? (
  <p className="mt-6 rounded-lg bg-white p-8 text-slate-600">
    Loading products...
  </p>
) : error ? (
  <p className="mt-6 rounded-lg bg-white p-8 text-red-600">
    Products could not be loaded. Please try again.
  </p>
) : filteredProducts.length > 0 ? (
  <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
    {sortedProducts.map((product) => (
      <ProductCard
  key={product.id}
  product={product}
  onAddToCart={addToCart}
  quantity={
    cart.find((item) => item.product.id === product.id)?.quantity ?? 0
  }
  onUpdateQuantity={updateQuantity}
/>
    ))}
  </div>
) : (
  <p className="mt-6 rounded-lg bg-white p-8 text-slate-600">
    No products found. Try another search or category.
  </p>
)}

        </section>
      </main>
    </div>
  )
}

export default App
