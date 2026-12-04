import { formatOrderPrice, paymentMethodLabels, type OrderDetails } from "./orderService";

export function invoiceNumber(orderId: number) {
  return `SV-INV-${String(orderId).padStart(6, "0")}`;
}

export async function createInvoicePdf(order: OrderDetails) {
  const { jsPDF } = await import("jspdf");
  const number = invoiceNumber(order.id);
  const pdf = new jsPDF({ format: "a4", compress: true });
  pdf.setProperties({ title: `ShopVerse invoice ${number}` });

  // Render with browser fonts so delivery addresses and prices retain their characters.
  const canvas = document.createElement("canvas");
  canvas.width = 1190;
  canvas.height = 1684;
  const canvasContext = canvas.getContext("2d");
  if (!canvasContext) throw new Error("Unable to prepare the invoice PDF.");
  const context: CanvasRenderingContext2D = canvasContext;
  const margin = 84;
  const maxWidth = canvas.width - 2 * margin;
  const right = canvas.width - margin;
  let y = margin;
  let page = 1;

  function startPage() {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#12342b";
    context.fillRect(margin, margin, maxWidth, 120);
    context.fillStyle = "#ffffff";
    context.font = "bold 42px sans-serif";
    context.fillText("ShopVerse Invoice", margin + 25, margin + 54);
    context.font = "26px sans-serif";
    context.fillText(`${number}  ·  Page ${page}`, margin + 25, margin + 94);
    y = margin + 174;
  }

  function finishPage() {
    if (page > 1) pdf.addPage();
    pdf.addImage(canvas, "PNG", 0, 0, 210, 297, undefined, "FAST");
  }

  function wrap(text: string, font: string, width: number) {
    context.font = font;
    const words = text.trim().split(/\s+/);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function ensureRoom(height: number) {
    if (y + height <= canvas.height - margin) return false;
    finishPage();
    page++;
    startPage();
    return true;
  }

  function write(text: string, bold = false) {
    const font = `${bold ? "bold " : ""}29px sans-serif`;
    for (const row of wrap(text, font, maxWidth)) {
      ensureRoom(42);
      drawText(row, margin, maxWidth, font);
      y += 42;
    }
  }

  function drawText(text: string, x: number, width: number, font: string, align: CanvasTextAlign = "left") {
    context.fillStyle = "#17212b";
    context.font = font;
    context.textAlign = align;
    context.fillText(text, x, y, width);
    context.textAlign = "left";
  }

  function itemColumns() {
    context.fillStyle = "#e7f0eb";
    context.fillRect(margin, y - 30, maxWidth, 44);
    const font = "bold 25px sans-serif";
    drawText("Description", margin + 12, 460, font);
    drawText("Qty", margin + 555, 80, font, "right");
    drawText("Unit price", margin + 775, 185, font, "right");
    drawText("Amount", right - 12, 220, font, "right");
    y += 52;
  }

  function charge(label: string, value: string, bold = false) {
    const font = `${bold ? "bold " : ""}27px sans-serif`;
    drawText(label, margin + 12, 420, font);
    drawText(value, right - 12, 490, font, "right");
    y += 42;
  }

  startPage();
  write(`Order #${order.id}  ·  Order date ${order.createdAt.slice(0, 10)}`, true);
  write(`Payment method: ${paymentMethodLabels[order.paymentMethod]}`);
  write(`Order status: ${order.status.replaceAll("_", " ").toLowerCase()}`);
  y += 22;
  write("Delivery address", true);
  write(order.delivery.name);
  write(order.email);
  write([order.delivery.address, order.delivery.city, order.delivery.state, order.delivery.pincode]
    .filter(Boolean).join(", "));
  if (order.delivery.phone) write(order.delivery.phone);
  y += 22;
  ensureRoom(100);
  itemColumns();
  const itemFont = "26px sans-serif";
  for (const item of order.items) {
    const lines = wrap(item.name, itemFont, 460);
    if (ensureRoom(Math.max(1, lines.length) * 38 + 12)) itemColumns();
    drawText(String(item.quantity), margin + 555, 80, itemFont, "right");
    drawText(formatOrderPrice(item.unitPrice), margin + 775, 185, itemFont, "right");
    drawText(formatOrderPrice(item.lineTotal), right - 12, 220, itemFont, "right");
    for (const line of lines) {
      if (ensureRoom(38)) itemColumns();
      drawText(line, margin + 12, 460, itemFont);
      y += 38;
    }
    y += 12;
  }
  y += 28;
  ensureRoom(6 * 42);
  const subtotalInPaise = order.items.reduce((sum, item) => sum + Math.round(item.lineTotal * 100), 0);
  write("Charges summary · INR", true);
  charge("Item subtotal", formatOrderPrice(subtotalInPaise / 100));
  charge("GST", "No separate amount recorded");
  charge("Convenience fee", formatOrderPrice(0));
  charge("Platform fee", formatOrderPrice(0));
  context.fillStyle = "#e7f0eb";
  context.fillRect(margin, y - 31, maxWidth, 46);
  charge("Order total", formatOrderPrice(order.totalAmount), true);
  finishPage();
  return pdf.output("blob");
}
export function downloadInvoicePdf(pdf: Blob, name: string) {
  const url = URL.createObjectURL(pdf);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
