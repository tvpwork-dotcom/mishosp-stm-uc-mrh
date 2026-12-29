/* ค่าตั้งของหน้าเว็บ (ห้ามใส่ค่าลับ เพราะทุกคนอ่านได้) */
window.DASHBOARD_CONFIG = {
  // URL เว็บแอปของ gas/Code.gs (ชีตข้อมูลชดเชย) ว่าง = ยังไม่ติดตั้ง
  apiUrl: 'https://script.google.com/macros/s/AKfycbynY4kVLjfO2Er8ZD3ZhCOGXXEOloNK8GtC7BySQfb6P6B6p6Fg93ahN87OefKuKTavtA/exec',
  // ระบบสมาชิกกลางเดิมของแม่สะเรียง V2
  authUrl: 'https://script.google.com/macros/s/AKfycbwISnVZpvV0HIrbc_ZemSvNsuwbZuTpX1sk-S9Pr34FGaOz9y-j_ptKTs8s0Y7jFEN83Q/exec',
  adminUrl: 'https://script.google.com/macros/s/AKfycbxEAIAFJ9XjuKu3fIDbe6i9Sh7TzqvzLXOKr1HQSVKk_8MEy_irdsQaHIhoRBPHvXqugQ/exec',
  // ปีงบประมาณแรกที่แสดงบนเว็บ (ข้อมูลก่อนหน้ายังอยู่ในชีต) แก้เลขนี้เพื่อแสดงย้อนหลังมากขึ้น
  minYear: 2568,
  credit: 'พัฒนาโดย กลุ่มงานประกันสุขภาพและยุทธศาสตร์ โรงพยาบาลแม่สะเรียง',
  dataAdminUrl: 'https://script.google.com/macros/s/AKfycbwGfN956Ym-iJDDkohz4QfNv3E3AmHyUzi5pI3eWmJgmSXc2UoLB5uuz8xzJtZEOJs4tQ/exec' // หน้านำเข้าข้อมูล (deployment ชุดผู้ดูแลของ gas/)
};
