fetch('../data/products.json')
  .then((res) => res.json())
  .then(products => {
    window.products = products;
 
    const container = document.getElementById("product-list");
    
    products.forEach((product) => {
   
      const productCard =`
      
        <div class="product-card">
          <img src="${product.image}" alt="${product.name}" class="product-img">
          <h3>${product.name}</h3>
          <p>${product.description}</p>
          <span>${product.price}</span>
          <button onclick="addToCart(${product.id})">Add To Cart</button>
        </div>
      `;
      container.innerHTML += productCard
    });
  });
