
const cart = [];

function addToCart(productId) {
    const product = products.find(p => p.id === productId)
    if(product){
        cart.push(product);
        console.log(cart);
    }
}