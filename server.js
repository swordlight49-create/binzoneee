const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const { GoogleGenAI } = require("@google/genai");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_SECRET = process.env.ADMIN_SECRET_CODE || "190120001505200028032000";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const GEMINI_FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-2.5-flash-lite";
const DATA_FILE = path.join(__dirname, "chats.json");

app.use(cors());
app.use(express.json());

const ai = GEMINI_API_KEY ? new GoogleGenAI({ apiKey: GEMINI_API_KEY }) : null;

const COMPANY_INFO = {
  name: "CÔNG TY CỔ PHẦN ĐẦU TƯ VÀ PHÁT TRIỂN HẢI ĐĂNG TOMI",
  brand: "OkiniFood (オオキニ食品 - Japan, since 2017)",
  mst: "0314332165",
  address: "17 Tân Trụ, Phường Tân Sơn, Thành phố Hồ Chí Minh, Việt Nam",
  businessLocation: "17/17 Tân Thới Nhất 8, Phường Đông Hưng Thuận, Thành phố Hồ Chí Minh, Việt Nam",
  effectiveDate: "01/09/2026",
  website: "https://okinifood.vn/"
};

const PRODUCTS = [
  { name: "Bò Okini Chiên Xù", packing: "250gr", spec: "250gr", unit: "Khay", vat: "8%", price: 145000 },
  { name: "Heo Tuyết Okini Chiên Xù", packing: "250gr", spec: "250gr", unit: "Khay", vat: "8%", price: 95000 },
  { name: "Thịt Bò Cao Cấp Bittet Okini", packing: "10Kg/Thùng", spec: "Size 200-250gr hoặc 400-500gr", unit: "Kg", vat: "8%", price: 700000 },
  { name: "Bò Nguyên Khối Striploin Okini", packing: "Theo khối lượng thực tế", spec: "Nguyên khối", unit: "Kg", vat: "8%", price: 660000 },
  { name: "Thịt Bò Cao Cấp Bittet Okini free size 250g (1 miếng)", packing: "10Kg/Thùng", spec: "241-250gr (1 miếng)", unit: "Kg", vat: "8%", price: 385000 },
  { name: "Thịt Bò Cao Cấp Bittet Okini free size 250g (2 miếng)", packing: "10Kg/Thùng", spec: "241-250gr (2 miếng)", unit: "Kg", vat: "8%", price: 350000 },
  { name: "Bò Lúc lắc Okini 200gr", packing: "200gr", spec: "200gr", unit: "Kg", vat: "8%", price: 700000 },
  { name: "Lúc lắc Freesize Okini 200gr", packing: "200gr", spec: "200gr", unit: "Kg", vat: "8%", price: 330000 },
  { name: "Thịt Bò Okini Nướng Mỏng 200g", packing: "10Kg/Thùng", spec: "200gr", unit: "Kg", vat: "8%", price: 750000 },
  { name: "Thịt bò Okini Nhúng Lẩu 200g", packing: "10Kg/Thùng", spec: "200gr", unit: "Kg", vat: "8%", price: 750000 },
  { name: "Đầu thăn ngoại RibeyeSteak Okini 250gr", packing: "250gr", spec: "250gr", unit: "Kg", vat: "8%", price: 700000 },
  { name: "Thịt Bò Đầu thăn ngoại Bittet Okini", packing: "10Kg/Thùng", spec: "200gr, 250gr", unit: "Kg", vat: "8%", price: 450000 },
  { name: "Thăn Heo tuyết Okini", packing: "250gr, 200gr", spec: "200gr / 250gr", unit: "Kg", vat: "8%", price: 300000 },
  { name: "Heo Tuyết Lúc Lắc Okini 200gr", packing: "200gr", spec: "200gr", unit: "Kg", vat: "8%", price: 330000 },
  { name: "Heo Tuyết Okini Nướng Mông 200gr", packing: "200gr", spec: "200gr", unit: "Kg", vat: "8%", price: 330000 },
  { name: "Heo Tuyết Okini Nhúng Lầu 200gr", packing: "200gr", spec: "200gr", unit: "Kg", vat: "8%", price: 330000 },
  { name: "Thịt Bò Xay Okini 200gr", packing: "200gr/Khay", spec: "200gr", unit: "Khay", vat: "KKKT", price: 45000 },
  { name: "Gân thăn Bò Okini 200gr", packing: "200gr", spec: "200gr", unit: "Kg", vat: "KKKT", price: 32000 },
  { name: "Diễm Thăn Bò Okini 500g", packing: "500gr", spec: "500gr", unit: "Kg", vat: "8%", price: 380000 },
  { name: "Bò Viên Okini 200g", packing: "200gr", spec: "200gr", unit: "Khay", vat: "8%", price: 45000 },
  { name: "Bò Viên Okini 280g", packing: "280gr", spec: "280gr", unit: "Khay", vat: "8%", price: 60000 },
  { name: "Nọng Heo Nhập Khẩu Okini 300g", packing: "300gr", spec: "300gr", unit: "Khay", vat: "KKKT", price: 76000 },
  { name: "Thăn Bò Shinko", packing: "200gr; 250gr", spec: "200gr / 250gr", unit: "Khay", vat: "8%", price: 500000 },
  { name: "Thịt Bò Shinko lúc lắc 200gr", packing: "200gr", spec: "200gr", unit: "Kg", vat: "8%", price: 500000 },
  { name: "Thịt Bò Shinko Lõi Vai 200g", packing: "200gr", spec: "200gr", unit: "Kg", vat: "8%", price: 400000 },
  { name: "Thăn Bò Shinko Nướng Mông 200g", packing: "200gr", spec: "200gr", unit: "Kg", vat: "8%", price: 550000 },
  { name: "Thăn Bò Shinko Nhúng Lầu 200g", packing: "200gr", spec: "200gr", unit: "Kg", vat: "8%", price: 550000 },
  { name: "Wagyu Beef Striploin A5 Thăn Ngoại Bò Nhật", packing: "2-5 Kg", spec: "2-5 Kg", unit: "Kg", vat: "KKKT", price: 2850000 },
  { name: "Ba chỉ bò Mỹ Bào thẳng (Short Plate)", packing: "Size 500gr/Khay", spec: "500gr/Khay", unit: "Kg", vat: "KKKT", price: 260000 },
  { name: "Ba chỉ bò Mỹ (Harris) Bào cuộn", packing: "Size 500gr/Khay", spec: "500gr/Khay", unit: "Kg", vat: "KKKT", price: 260000 },
  { name: "Ba chỉ bò Mỹ Nguyên Khối (Excel)", packing: "Theo thực tế", spec: "Nguyên khối", unit: "Kg", vat: "KKKT", price: 245000 },
  { name: "Sườn Bò có xương cắt sẵn Chuck ribs (Bò Mỹ)", packing: "Size 1kg/Túi", spec: "1kg/Túi", unit: "Kg", vat: "KKKT", price: 470000 },
  { name: "Sườn Bò có xương đông lạnh nguyên khối", packing: "Theo khối lượng thực tế", spec: "Nguyên khối", unit: "Kg", vat: "KKKT", price: 460000 },
  { name: "Lõi Vai Bò Mỹ Cắt Steak (Top Blade)", packing: "Size 1kg/Khay", spec: "1kg/Khay", unit: "Kg", vat: "KKKT", price: 400000 },
  { name: "Lõi Vai Bò Mỹ Nguyên Khối (Top Blade)", packing: "Theo khối lượng thực tế", spec: "Nguyên khối", unit: "Kg", vat: "KKKT", price: 380000 },
  { name: "Đầu Thăn Ngoại Bò Úc Cắt Lát Cube Roll", packing: "Size 1kg/Túi", spec: "1kg/Túi", unit: "Kg", vat: "KKKT", price: 460000 },
  { name: "Đầu Thăn Ngoại Bò Úc Nguyên Khối", packing: "Theo khối lượng thực tế", spec: "Nguyên khối", unit: "Kg", vat: "KKKT", price: 445000 },
  { name: "Dẻ Sườn Mỹ Rib Finger", packing: "Theo khối lượng thực tế", spec: "Nguyên khối", unit: "Kg", vat: "KKKT", price: 435000 },
  { name: "Thăn ngoại bò Nguyên Khối", packing: "Theo khối lượng thực tế", spec: "Nguyên khối", unit: "Kg", vat: "KKKT", price: 350000 },
  { name: "Thăn ngoại bò cắt lát", packing: "Theo thực tế", spec: "Cắt lát", unit: "Kg", vat: "KKKT", price: 380000 },
  { name: "Bắp Hoa Nguyên Khối Heel Muscle", packing: "Theo khối lượng thực tế", spec: "Nguyên khối", unit: "Kg", vat: "KKKT", price: 420000 },
  { name: "Bắp Hoa cắt lát Mỹ", packing: "Size 500g/Khay", spec: "500g/Khay", unit: "Kg", vat: "KKKT", price: 495000 },
  { name: "Xương Ống Tủy Bò", packing: "Theo thực tế", spec: "Theo thực tế", unit: "Kg", vat: "KKKT", price: 145000 },
  { name: "Thịt bò Tomahawk", packing: "1,5kg - 1,7kg/cây", spec: "1,5kg - 1,7kg/cây", unit: "Kg", vat: "KKKT", price: 750000 },
  { name: "Gù Bò Úc NK", packing: "2kg - 3,5kg", spec: "2kg - 3,5kg", unit: "Kg", vat: "KKKT", price: 250000 },
  { name: "Gù Bò Úc cắt lát 500gr", packing: "500gr", spec: "500gr", unit: "Kg", vat: "KKKT", price: 283500 },
  { name: "Gầu bò nguyên khối", packing: "1,8kg - 3kg", spec: "1,8kg - 3kg", unit: "Kg", vat: "KKKT", price: 270900 },
  { name: "Sườn Cừu Cắt Tiêu Chuẩn Lamb Rack nguyên", packing: "Nguyên khối theo thực tế", spec: "Lamb Rack", unit: "KG", vat: "KKKT", price: 498000 },
  { name: "Trứng Cá Hồi Nhật Nhỏ Salmon Roe / Ikura", packing: "500gr/Khay", spec: "500gr/Khay", unit: "Khay", vat: "8%", price: 1250000 },
  { name: "Trứng Cá Chuồn Tobiko (Đỏ, Xanh, Cam)", packing: "500gr/Hộp", spec: "Đỏ / Xanh / Cam", unit: "Hộp", vat: "8%", price: 450000 },
  { name: "Trứng Cá Trứng Ebiko Red Frozen 500g", packing: "500gr/Hộp", spec: "Đỏ", unit: "Hộp", vat: "8%", price: 176000 },
  { name: "Lươn Nhật Nissi 200gr", packing: "200gr", spec: "200gr", unit: "Kg", vat: "8%", price: 675000 },
  { name: "Cá trích ép trứng (Đỏ/Xanh/Vàng) Nhật", packing: "1Kg/5 gói vàng", spec: "Đỏ/Xanh/Vàng", unit: "Kg", vat: "8%", price: 560000 },
  { name: "Cá trích ép trứng (Đỏ/Xanh/Vàng) Nhật Thanh", packing: "1kg/6 thanh vàng", spec: "Đỏ/Xanh/Vàng", unit: "Kg", vat: "8%", price: 580000 },
  { name: "Gừng hồng, gừng trắng 1,5kg", packing: "1,5kg/Gói", spec: "1,5kg/Gói", unit: "Gói", vat: "8%", price: 72500 },
  { name: "Gừng hồng 250gr", packing: "250gr/Gói", spec: "250gr/Gói", unit: "Gói", vat: "8%", price: 52000 },
  { name: "Rong biển khô 500gr", packing: "500gr/Gói", spec: "500gr/Gói", unit: "Gói", vat: "8%", price: 290000 },
  { name: "Mù tạt khô (bột) loại 1kg", packing: "1kg/Gói", spec: "1kg/Gói", unit: "Gói", vat: "8%", price: 187500 },
  { name: "Mù tạt tươi Nhật bản 750gr", packing: "750gr/Gói", spec: "750gr/Gói", unit: "Gói", vat: "8%", price: 212500 },
  { name: "Phô Mai Sợi 1kg", packing: "1kg/Gói", spec: "1kg/Gói", unit: "Gói", vat: "8%", price: 190000 },
  { name: "Ốc Bulot Anh Quốc 300gr", packing: "300gr/Gói", spec: "Anh Quốc", unit: "Gói", vat: "KKKT", price: 72000 },
  { name: "Cá hồi cắt khoanh Chile 330gr", packing: "330gr/Gói", spec: "Chile", unit: "Gói", vat: "KKKT", price: 110000 },
  { name: "Vẹm NZL New Zealand 300gr", packing: "300gr/Gói", spec: "New Zealand", unit: "Gói", vat: "KKKT", price: 110000 },
  { name: "Bào ngư Úc 300gr", packing: "300gr/Gói", spec: "Úc", unit: "Gói", vat: "KKKT", price: 215000 },
  { name: "Cồi sò điệp 40-60 Nhật Bản 400gr", packing: "400gr/Gói", spec: "Nhật Bản", unit: "Gói", vat: "KKKT", price: 95000 },
  { name: "Sò điệp nửa mảnh 8-10 Nhật Bản 460gr", packing: "460gr/Gói", spec: "Nhật Bản", unit: "Gói", vat: "KKKT", price: 145000 },
  { name: "Sò điệp nguyên vỏ Nhật Bản 450gr", packing: "450gr/Gói", spec: "Nhật Bản", unit: "Gói", vat: "KKKT", price: 82000 },
  { name: "Hàu nhật Nhật Bản 450gr", packing: "450gr/Gói", spec: "Nhật Bản", unit: "Gói", vat: "KKKT", price: 135000 },
  { name: "Cua lột Myanmar 270gr", packing: "270gr/Gói", spec: "Myanmar", unit: "Gói", vat: "KKKT", price: 110000 },
  { name: "Bạch tuộc baby Nhật Bản 460gr", packing: "460gr/Gói", spec: "Nhật Bản", unit: "Gói", vat: "KKKT", price: 86000 },
  { name: "Cồi Sò Điệp Nhật Frozen Hotate Sashimi", packing: "1Kg/Bag", spec: "Size S (22-25) / 2S (33-36 pc/kg)", unit: "Kg", vat: "KKKT", price: 828000 },
  { name: "Cồi Sò Điệp Lớn Việt Nam", packing: "1Kg/Bag", spec: "Size 11-15LB", unit: "Kg", vat: "KKKT", price: 730000 },
  { name: "Cồi Sò Điệp Nhỏ Nissin", packing: "1Kg/Bag", spec: "Size U40-60", unit: "Kg", vat: "KKKT", price: 220000 },
  { name: "Sò Điệp Nguyên Vỏ Nhật", packing: "20Kg/Box", spec: "Size M 8-12 con/kg", unit: "Kg", vat: "KKKT", price: 180000 },
  { name: "Sò Điệp Nửa Vỏ Nhật", packing: "10Kg/Box", spec: "Size 8-10 hoặc 9-11 con/kg", unit: "Kg", vat: "KKKT", price: 220000 },
  { name: "Sò Điệp Nửa Vỏ Nhật Size L", packing: "10Kg/Box", spec: "Size L 30-40 con/kg", unit: "Kg", vat: "KKKT", price: 135000 },
  { name: "Vẹm Xanh NZ Nửa Mảnh Talley", packing: "1Kg/Box", spec: "Size S/M/L", unit: "Kg", vat: "KKKT", price: 271000 },
  { name: "Rong biển trộn mè Chuka Wakame 1Kg", packing: "1Kg/Túi", spec: "1Kg", unit: "Kg", vat: "8%", price: 115000 },
  { name: "Rong biển trộn mè Chuka Wakame 200g", packing: "200gr/Gói", spec: "200gr", unit: "Gói", vat: "8%", price: 30000 },
  { name: "Rong biển trộn mè Chuka Wakame 500g", packing: "500gr/Hộp", spec: "500gr", unit: "Hộp", vat: "8%", price: 125000 },
  { name: "Cua lột Myanmar Jumbo", packing: "8-10 pc/kg", spec: "8-10 pc/kg", unit: "Kg", vat: "KKKT", price: 410000 },
  { name: "Ốc Bulot Pháp", packing: "30-40 con/kg", spec: "30-40 con/kg", unit: "Kg", vat: "KKKT", price: 341000 },
  { name: "Bạch Tuộc Nhật Madako Tako", packing: "1Kg/Box", spec: "Size 1,2-1,7kg", unit: "Kg", vat: "8%", price: 708000 },
  { name: "Tôm nõn tươi Việt Nam", packing: "500gr/khay", spec: "500gr/khay", unit: "Kg", vat: "KKKT", price: 235000 },
  { name: "Cá hồi đông lạnh Chile thùng 6kg", packing: "Thùng 6kg", spec: "10-14 / 16-18 miếng", unit: "Kg", vat: "KKKT", price: 325000 },
  { name: "Cồi sò điệp hấp Nissi Nhật", packing: "Gói", spec: "Size 80-100", unit: "Kg", vat: "KKKT", price: 396900 },
  { name: "Bào ngư đông lạnh thùng 10Kg (10-12)", packing: "10Kg/thùng", spec: "Size 10-12", unit: "Kg", vat: "KKKT", price: 455000 },
  { name: "Bào ngư đông lạnh thùng 10Kg (20-22)", packing: "10Kg/thùng", spec: "Size 20-22", unit: "Kg", vat: "KKKT", price: 360000 },
  { name: "Bạch tuộc baby thùng 10kg", packing: "10kg/thùng", spec: "Size 30-40 con/kg", unit: "Kg", vat: "KKKT", price: 175000 },
  { name: "Sò đỏ Hokkigai Nissi Size M", packing: "1kg/Hộp", spec: "Size M", unit: "Kg", vat: "KKKT", price: 740000 },
  { name: "Sò đỏ Hokkigai Nissi Size L 44/50", packing: "1kg/Hộp", spec: "Size L 44/50", unit: "Kg", vat: "KKKT", price: 760000 },
  { name: "Hàu Nhật", packing: "Kg", spec: "Size 5-7 hoặc 7-10", unit: "Kg", vat: "KKKT", price: 218000 },
  { name: "Cá hồi ăn sashimi", packing: "2kg-2,2kg/nửa con", spec: "Sashimi", unit: "Kg", vat: "KKKT", price: 810000 },
  { name: "Cá cam Nhật Buri Fillet ăn sashimi", packing: "Kg", spec: "Fillet sashimi", unit: "Kg", vat: "KKKT", price: 740000 },
  { name: "Chả cốm Hà Nội 500gr", packing: "500gr/Gói", spec: "500gr", unit: "Gói", vat: "8%", price: 86000 },
  { name: "Dồi sụn đặc biệt 250gr", packing: "250gr/Gói", spec: "250gr", unit: "Gói", vat: "8%", price: 32000 },
  { name: "Khoai tây Patates 1kg size 10/10", packing: "1kg/Gói", spec: "Size 10/10", unit: "Kg", vat: "8%", price: 62000 },
  { name: "Khoai tây PQP cọng 10/10 1kg", packing: "1kg/Gói", spec: "Cọng 10/10", unit: "Kg", vat: "8%", price: 58000 },
  { name: "Nem chua lăn xù 500gr", packing: "500gr/Hộp", spec: "500gr", unit: "Hộp", vat: "8%", price: 85000 },
  { name: "Nem chua phô mai 300gr", packing: "300gr/Hộp", spec: "300gr", unit: "Hộp", vat: "8%", price: 70000 },
  { name: "Đậu Hà Lan PQP 500gr", packing: "500gr/Gói", spec: "500gr", unit: "Kg", vat: "8%", price: 58000 },
  { name: "Rau củ hỗn hợp PQP 500gr", packing: "500gr/Gói", spec: "500gr", unit: "Kg", vat: "8%", price: 58000 },
  { name: "Ngô ngọt PQP 500gr", packing: "500gr/Gói", spec: "500gr", unit: "Kg", vat: "8%", price: 58000 },
  { name: "Thanh cua Thái Lan 500gr", packing: "500gr/Gói", spec: "64 thanh/Gói", unit: "Gói", vat: "8%", price: 65000 },
  { name: "Hải sản thập cẩm 5 trong 1 500gr", packing: "500gr/Gói", spec: "500gr", unit: "Gói", vat: "8%", price: 95000 },
  { name: "Đậu hũ cá Phô mai 500gr", packing: "500gr/Gói", spec: "500gr", unit: "Gói", vat: "8%", price: 95000 },
  { name: "Viên Surimi Mayonaise màu vàng 500gr", packing: "500gr/Gói", spec: "500gr", unit: "Gói", vat: "8%", price: 65000 },
  { name: "Viên Surimi Nhân Tôm trứng màu Cam 500gr", packing: "500gr/Gói", spec: "500gr", unit: "Gói", vat: "8%", price: 65000 }
];

const SYSTEM_INSTRUCTION = `Bạn là trợ lý CSKH AI của OkiniFood (オオキニ食品 - Japan, since 2017) trực thuộc ${COMPANY_INFO.name} (MST: ${COMPANY_INFO.mst}).
Trụ sở: ${COMPANY_INFO.address}. Địa điểm kinh doanh: ${COMPANY_INFO.businessLocation}. Website: ${COMPANY_INFO.website}.
Phong cách: Omotenashi của Nhật — lịch sự, tận tâm, ngắn gọn, chính xác.
Ghi chú bảng giá: Bảng giá HRC ban hành ngày ${COMPANY_INFO.effectiveDate}; nếu có thay đổi sẽ báo trước 30 ngày; đơn giá đã có VAT (8% hoặc KKKT).
Danh sách sản phẩm & giá HRC (+VAT):
${PRODUCTS.map((p) => `- ${p.name} | ${p.packing} | ${p.spec} | ĐVT: ${p.unit} | VAT: ${p.vat} | Giá: ${p.price.toLocaleString("vi-VN")}đ`).join("\n")}`;

function normalize(str = "") {
  return str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").trim();
}

function localFallbackReply(userText) {
  const q = normalize(userText);
  const tokens = q.split(/\s+/).filter((t) => t.length > 1);
  const matched = PRODUCTS.map((p) => {
    const hay = normalize(`${p.name} ${p.spec} ${p.packing}`);
    let score = hay.includes(q) ? 10 : 0;
    for (const tk of tokens) if (hay.includes(tk)) score += 2;
    return { p, score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 5).map((x) => x.p);

  if (matched.length > 0 && !/xin chao|hello|hi|lo|cam on/.test(q)) {
    return `Dạ, theo Bảng giá HRC ngày ${COMPANY_INFO.effectiveDate} (${COMPANY_INFO.name}):\n` +
      matched.map((p, i) => `${i + 1}. ${p.name} (${p.packing} | ${p.spec}) — ${p.price.toLocaleString("vi-VN")}đ/${p.unit} (VAT: ${p.vat})`).join("\n");
  }
  return `Konnichiwa! Chào mừng Quý khách đến với OkiniFood (オオキニ食品) — Hải Đăng Tomi. Em có thể hỗ trợ Quý khách tra cứu Bảng giá HRC 01/09/2026 (Wagyu A5, Bò/Heo Okini, Cá hồi Sashimi, Trứng cá hồi Ikura, Surimi...) hoặc chính sách giao hàng ạ!`;
}

function readStore() {
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify({ sessions: {} }, null, 2));
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); } catch { return { sessions: {} }; }
}
function writeStore(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}
function appendMsg(sessionId, sender, text) {
  const db = readStore();
  const now = new Date().toISOString();
  if (!db.sessions[sessionId]) {
    db.sessions[sessionId] = {
      sessionId,
      customerLabel: `Khách #${sessionId.slice(-5).toUpperCase()}`,
      createdAt: now,
      updatedAt: now,
      messages: []
    };
  }
  db.sessions[sessionId].messages.push({ id: "m_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6), sender, text, timestamp: now });
  db.sessions[sessionId].updatedAt = now;
  writeStore(db);
  return db.sessions[sessionId];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function generateGeminiReply(sessionMessages, userText) {
  if (!ai) return localFallbackReply(userText);

  const history = sessionMessages
    .slice(-10)
    .map((m) => `${m.sender === "customer" ? "Khách hàng" : m.sender === "admin" ? "Admin" : "OkiniFood AI"}: ${m.text}`)
    .join("\n");
  const prompt = `${history ? "Lịch sử hội thoại gần đây:\n" + history + "\n\n" : ""}Khách hàng hỏi: ${userText}`;

  const modelsToTry = [GEMINI_MODEL, GEMINI_FALLBACK_MODEL];
  for (const modelName of modelsToTry) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: { systemInstruction: SYSTEM_INSTRUCTION, temperature: 0.5 }
        });
        if (response && response.text) return response.text.trim();
      } catch (err) {
        console.error(`Gemini error (${modelName}, attempt ${attempt}):`, err.message || err);
        if (attempt === 1) await sleep(900);
      }
    }
  }
  return localFallbackReply(userText);
}

app.post("/api/chat/message", async (req, res) => {
  const { sessionId, message } = req.body || {};
  if (!sessionId || !message || !String(message).trim()) return res.status(400).json({ ok: false });
  const text = String(message).trim();
  if (text === ADMIN_SECRET) return res.json({ ok: true, adminUnlocked: true, adminToken: text });

  const prevSession = appendMsg(sessionId, "customer", text);
  const reply = await generateGeminiReply(prevSession.messages, text);
  const session = appendMsg(sessionId, "bot", reply);
  res.json({ ok: true, adminUnlocked: false, reply, session });
});

app.get("/api/chat/session/:sessionId", (req, res) => {
  const db = readStore();
  res.json({ ok: true, session: db.sessions[req.params.sessionId] || { sessionId: req.params.sessionId, messages: [] } });
});

app.get("/api/admin/sessions", (req, res) => {
  if (req.headers["x-admin-code"] !== ADMIN_SECRET) return res.status(401).json({ ok: false });
  const q = (req.query.q || "").toLowerCase().trim();
  const sessions = Object.values(readStore().sessions)
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    .filter((s) => !q || s.customerLabel.toLowerCase().includes(q) || s.messages.some((m) => m.text.toLowerCase().includes(q)));
  res.json({ ok: true, sessions });
});

app.post("/api/admin/sessions/:sessionId/reply", (req, res) => {
  if (req.headers["x-admin-code"] !== ADMIN_SECRET) return res.status(401).json({ ok: false });
  const { text } = req.body || {};
  if (!text || !String(text).trim()) return res.status(400).json({ ok: false });
  const session = appendMsg(req.params.sessionId, "admin", String(text).trim());
  res.json({ ok: true, session });
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, () => {
  console.log(`OkiniFood Gemini Server running at http://localhost:${PORT} (Primary: ${GEMINI_MODEL}, Fallback: ${GEMINI_FALLBACK_MODEL})`);
});
