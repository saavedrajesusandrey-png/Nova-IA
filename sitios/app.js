const boton = document.getElementById("boton");
const salida = document.getElementById("salida");
let clicks = 0;

boton.addEventListener("click", () => {
  clicks++;
  salida.textContent = "¡Llevas " + clicks + " clic" + (clicks > 1 ? "s" : "") + "! 🎉";
  console.log("Clic registrado:", clicks);
});
