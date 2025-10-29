// server.js (обновлённый)
const express = require('express');
const path = require('path');
const app = express();
const { Parser } = require('json2csv');

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

app.use(express.json());
app.use(express.static(path.join(__dirname)));

// --- Конфигурации для приемки и отгрузки ---
let WAREHOUSE_CONFIG = {
  in: {
    maxCapacity: 2,
    workHours: { start: 6, end: 22 },
    storageBlocks: ['кровати', 'мебель', 'техника', 'одежда', 'продукты']
  },
  out: {
    maxCapacity: 2,
    workHours: { start: 8, end: 20 },
    storageBlocks: ['экспорт', 'техника', 'упаковка']
  }
};

// --- Пользователи ---
const users = [
  { id: 1, username: 'admin', password: 'admin', role: 'admin' },
  { id: 2, username: 'user', password: 'user', role: 'user' }
];

// --- Поставщики ---
const suppliers = [
  { id: 1, name: 'ООО "Ромашка"', unloadTime: 45, contact: '+7 (999) 123-45-67', email: 'romashka@mail.ru', storageBlock: 'мебель', productType: 'мебель', flowType: 'in' },
  { id: 2, name: 'ИП Иванов', unloadTime: 30, contact: '+7 (888) 765-43-21', email: 'ivanov@mail.ru', storageBlock: 'мебель', productType: 'мягкая мебель', flowType: 'both' },
  { id: 3, name: 'ЗАО "Весна"', unloadTime: 60, contact: '+7 (777) 111-22-33', email: 'vesna@mail.ru', storageBlock: 'техника', productType: 'электроника', flowType: 'out' }
];

// --- Ворота ---
const gates = [
  { id: 1, name: 'Ворота А', location: 'Северная сторона', status: 'active', storageBlock: 'мебель', flowType: 'in' },
  { id: 2, name: 'Ворота Б', location: 'Южная сторона', status: 'active', storageBlock: 'техника', flowType: 'out' },
  { id: 3, name: 'Ворота В', location: 'Запад', status: 'maintenance', storageBlock: 'одежда', flowType: 'in' }
];

const bookings = []; // будут объекты с полями id, gateId, supplierId, date, startTime, endTime, duration, volume, transportSheet, flow, createdAt

// --- Утилиты ---
function isAdmin(user) { return user && user.role === 'admin'; }
function isUser(user) { return user && (user.role === 'user' || user.role === 'admin'); }

function auth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader) {
    const token = authHeader.split(' ')[1];
    const user = users.find(u => u.username === token);
    if (user) {
      req.user = user;
      return next();
    }
  }
  res.status(401).json({ error: 'Не авторизован' });
}

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

// --- Аутентификация ---
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const user = users.find(u => u.username === username && u.password === password);
  if (user) {
    res.json({ success: true, user: { id: user.id, username: user.username, role: user.role } });
  } else {
    res.status(401).json({ success: false, message: 'Неверные учетные данные' });
  }
});

// --- Общий набор данных для фронтенда ---
app.get('/api/data', auth, (req, res) => {
  // отдаём текущие данные, фронт ожидает suppliers, gates, bookings, warehouseConfig
  res.json({
    suppliers,
    gates,
    bookings,
    warehouseConfig: WAREHOUSE_CONFIG
  });
});

// --- Конфигурации склада ---
app.get('/api/warehouse/config/:flow', (req, res) => {
  const { flow } = req.params;
  if (!WAREHOUSE_CONFIG[flow]) return res.status(400).json({ error: 'Неверный flow' });
  res.json(WAREHOUSE_CONFIG[flow]);
});
app.put('/api/warehouse/config/:flow', auth, (req, res) => {
  if (!isAdmin(req.user)) return res.status(403).json({ error: 'Нет доступа' });
  const { flow } = req.params;
  if (!WAREHOUSE_CONFIG[flow]) return res.status(400).json({ error: 'Неверный flow' });
  const { maxCapacity, workHours, storageBlocks } = req.body;
  if (maxCapacity && (maxCapacity < 1 || maxCapacity > 1000))
    return res.status(400).json({ error: 'Capacity должна быть положительным числом' });
  if (workHours) {
    if (workHours.start < 0 || workHours.start > 23 || workHours.end < 1 || workHours.end > 24)
      return res.status(400).json({ error: 'Неверное время работы' });
    if (workHours.start >= workHours.end)
      return res.status(400).json({ error: 'Время начала должно быть раньше времени окончания' });
  }
  WAREHOUSE_CONFIG[flow] = { ...WAREHOUSE_CONFIG[flow], ...req.body };
  res.json({ message: 'Конфигурация обновлена', config: WAREHOUSE_CONFIG[flow] });
});

// --- Suppliers ---
app.get('/api/suppliers', auth, (req, res) => res.json(suppliers));
app.get('/api/suppliers/:id', auth, (req, res) => {
  const s = suppliers.find(x => x.id == req.params.id);
  if (!s) return res.status(404).json({ error: 'Поставщик не найден' });
  res.json(s);
});
app.post('/api/suppliers', auth, (req, res) => {
  if (!isAdmin(req.user)) return res.status(403).json({ error: 'Нет доступа' });
  const { name, unloadTime, contact, email, storageBlock, productType, flowType } = req.body;
  const newSupplier = {
    id: suppliers.length ? (Math.max(...suppliers.map(s=>s.id)) + 1) : 1,
    name,
    unloadTime: parseInt(unloadTime) || 60,
    contact: contact || '',
    email: email || '',
    storageBlock,
    productType: productType || '',
    flowType: flowType || 'in'
  };
  suppliers.push(newSupplier);
  res.json({ message: 'Поставщик добавлен', supplier: newSupplier });
});
app.put('/api/suppliers/:id', auth, (req, res) => {
  if (!isAdmin(req.user)) return res.status(403).json({ error: 'Нет доступа' });
  const supplier = suppliers.find(s => s.id == req.params.id);
  if (!supplier) return res.status(404).json({ error: 'Поставщик не найден' });
  Object.assign(supplier, req.body);
  res.json({ message: 'Поставщик обновлен', supplier });
});
app.delete('/api/suppliers/:id', auth, (req, res) => {
  if (!isAdmin(req.user)) return res.status(403).json({ error: 'Нет доступа' });
  const idx = suppliers.findIndex(s => s.id == req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Поставщик не найден' });
  suppliers.splice(idx, 1);
  res.json({ message: 'Поставщик удалён' });
});

// --- Gates ---
app.get('/api/gates', auth, (req, res) => res.json(gates));
app.get('/api/gates/:id', auth, (req, res) => {
  const g = gates.find(x => x.id == req.params.id);
  if (!g) return res.status(404).json({ error: 'Ворота не найдены' });
  res.json(g);
});
app.post('/api/gates', auth, (req, res) => {
  if (!isAdmin(req.user)) return res.status(403).json({ error: 'Нет доступа' });
  const { name, location, status, storageBlock, flowType } = req.body;
  const newGate = { id: gates.length ? (Math.max(...gates.map(g=>g.id)) + 1) : 1, name, location, status, storageBlock, flowType };
  gates.push(newGate);
  res.json({ message: 'Ворота добавлены', gate: newGate });
});
app.put('/api/gates/:id', auth, (req, res) => {
  if (!isAdmin(req.user)) return res.status(403).json({ error: 'Нет доступа' });
  const gate = gates.find(g => g.id == req.params.id);
  if (!gate) return res.status(404).json({ error: 'Ворота не найдены' });
  Object.assign(gate, req.body);
  res.json({ message: 'Ворота обновлены', gate });
});
app.delete('/api/gates/:id', auth, (req, res) => {
  if (!isAdmin(req.user)) return res.status(403).json({ error: 'Нет доступа' });
  const idx = gates.findIndex(g => g.id == req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Ворота не найдены' });
  gates.splice(idx, 1);
  res.json({ message: 'Ворота удалены' });
});

// --- Helpers for time overlap and parsing ---
function hmToMinutes(hm) {
  if (!hm) return 0;
  const [h, m] = String(hm).split(':').map(x => parseInt(x,10));
  return (isNaN(h) ? 0 : h) * 60 + (isNaN(m) ? 0 : m);
}
function intervalsOverlap(startA, endA, startB, endB) {
  return startA < endB && startB < endA;
}

// --- Bookings ---
app.post('/api/bookings', auth, (req, res) => {
  if (!isUser(req.user)) return res.status(403).json({ error: 'Нет доступа' });
  const { gateId, supplierId, date, startTime, volume, transportSheet, flow } = req.body;
  const supplier = suppliers.find(s => s.id == supplierId);
  const gate = gates.find(g => g.id == gateId);
  if (!supplier || !gate) return res.status(400).json({ error: 'Поставщик или ворота не найдены' });
  if (supplier.flowType !== 'both' && supplier.flowType !== gate.flowType)
    return res.status(400).json({ error: 'Несовпадение flowType между поставщиком и воротами' });

  const duration = supplier.unloadTime || 60;
  const startMin = hmToMinutes(startTime);
  const endMin = startMin + duration;
  // check overlap collision on same gate
  const conflicting = bookings.find(b => b.gateId == gateId && b.date === date && intervalsOverlap(hmToMinutes(b.startTime), hmToMinutes(b.endTime), startMin, endMin));
  if (conflicting) return res.status(400).json({ error: 'В это время ворота уже заняты' });

  const endTime = (() => {
    const endH = Math.floor(endMin / 60);
    const endM = endMin % 60;
    return `${String(endH).padStart(2,'0')}:${String(endM).padStart(2,'0')}`;
  })();

  const booking = {
    id: bookings.length ? (Math.max(...bookings.map(b=>b.id)) + 1) : 1,
    gateId: Number(gateId),
    supplierId: Number(supplierId),
    date,
    startTime,
    endTime,
    duration,
    volume,
    transportSheet: transportSheet || '',
    flow: gate.flowType,
    storageBlock: supplier.storageBlock,
    createdAt: new Date().toISOString()
  };
  bookings.push(booking);
  res.json({ message: 'Запись создана', booking });
});

// --- Availability matrix endpoint ---
// GET /api/availability-matrix?date=YYYY-MM-DD&supplierId=2&flow=in
app.get('/api/availability-matrix', auth, (req, res) => {
  const { date, supplierId, flow } = req.query;
  if (!date || !supplierId || !flow) return res.status(400).json({ error: 'Требуются параметры date, supplierId, flow' });
  const supplier = suppliers.find(s => s.id == supplierId);
  if (!supplier) return res.status(404).json({ error: 'Поставщик не найден' });
  if (!WAREHOUSE_CONFIG[flow]) return res.status(400).json({ error: 'Неверный flow' });

  const cfg = WAREHOUSE_CONFIG[flow];
  const startH = cfg.workHours.start;
  const endH = cfg.workHours.end;
  const maxCapacity = cfg.maxCapacity || 1;

  // build hourly slots (startH .. endH-1)
  const slots = [];
  for (let h = startH; h < endH; h++) {
    const startTime = `${String(h).padStart(2,'0')}:00`;
    const startMin = hmToMinutes(startTime);
    // compute totalLoad = number of bookings overlapping this hour for this flow
    const overlappingBookings = bookings.filter(b => b.date === date && b.flow === flow && intervalsOverlap(hmToMinutes(b.startTime), hmToMinutes(b.endTime), startMin, startMin + 60));
    const totalLoad = overlappingBookings.length;
    const slotAvailable = totalLoad < maxCapacity;

    // gates for this flow
    const gatesForFlow = gates.filter(g => g.flowType === flow);

    const gatesMap = {};
    gatesForFlow.forEach(g => {
      const gateBooked = bookings.some(b => b.date === date && b.gateId == g.id && intervalsOverlap(hmToMinutes(b.startTime), hmToMinutes(b.endTime), startMin, startMin + 60));
      const isStorageBlockCompatible = supplier.storageBlock === g.storageBlock;
      gatesMap[g.id] = {
        available: !gateBooked && slotAvailable && isStorageBlockCompatible,
        isBooked: gateBooked,
        isStorageBlockCompatible,
        storageBlock: g.storageBlock
      };
    });

    slots.push({
      time: startTime,
      startTime,
      totalLoad,
      maxCapacity,
      available: slotAvailable,
      gates: gatesMap
    });
  }

  res.json(slots);
});

// --- Reports ---
function getWeekNumberFromDate(dateString) {
  const d = new Date(dateString);
  const target = new Date(d.valueOf());
  const dayNr = (d.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = target.valueOf();
  const jan4 = new Date(target.getFullYear(), 0, 4);
  const dayDiff = Math.round((firstThursday - jan4) / 86400000);
  return 1 + Math.floor(dayDiff / 7);
}

app.get('/api/reports', auth, (req, res) => {
  if (!isUser(req.user)) return res.status(403).json({ error: 'Нет доступа' });

  const { supplierIds, weekNumber, productType, startDate, endDate, export: exportFormat, flow } = req.query;

  let result = bookings.slice();

  if (flow && (flow === 'in' || flow === 'out')) {
    result = result.filter(b => b.flow === flow);
  }

  if (supplierIds) {
    const ids = supplierIds.split(',').map(x => parseInt(x)).filter(Boolean);
    result = result.filter(b => ids.includes(b.supplierId));
  }

  if (weekNumber) {
    const w = parseInt(weekNumber);
    result = result.filter(b => getWeekNumberFromDate(b.date) === w);
  }

  if (productType) {
    result = result.filter(b => (b.productType || '').toLowerCase() === productType.toLowerCase() || ( (suppliers.find(s=>s.id==b.supplierId)||{}).productType||'' ).toLowerCase() === productType.toLowerCase());
  }

  if (startDate) result = result.filter(b => b.date >= startDate);
  if (endDate) result = result.filter(b => b.date <= endDate);

  const enriched = result.map(b => {
    const supplier = suppliers.find(s => s.id == b.supplierId) || {};
    const gate = gates.find(g => g.id == b.gateId) || {};
    return {
      id: b.id,
      date: b.date,
      startTime: b.startTime,
      endTime: b.endTime,
      gateId: b.gateId,
      gateName: gate.name || '',
      supplierId: b.supplierId,
      supplierName: supplier.name || '',
      productType: b.productType || supplier.productType || '',
      storageBlock: b.storageBlock,
      volume: b.volume,
      transportSheet: b.transportSheet || '',
      flow: b.flow
    };
  });
// --- CSV export: кастомный шаблон (A..G), без кавычек, с BOM, ; как разделитель ---
if (exportFormat && exportFormat.toLowerCase() === 'csv') {
  try {
    // Формируем строки только с нужными полями в нужном порядке
    const rowsForExport = enriched.map(b => ({
      transportSheet: b.transportSheet || '',
      supplierName: b.supplierName || '',
      volume: b.volume || '',
      date: b.date || '',
      startTime: b.startTime || '',
      endTime: b.endTime || '',
      productType: b.productType || ''
    }));

    // Заголовки (по колонкам A..G)
    const headers = ['Транспортный лист','Поставщик','Объем','Дата','Начало','Конец','Тип продукции'];

    const lines = [];
    lines.push(headers.join(';')); // используем точку с запятой как разделитель (лучше для Excel в RU локали)

    for (const r of rowsForExport) {
      // очищаем значения от символов, которые могут поломать CSV (переносы строки, ; и кавычки)
      const safe = [
        r.transportSheet,
        r.supplierName,
        r.volume,
        r.date,
        r.startTime,
        r.endTime,
        r.productType
      ].map(v => {
        const s = String(v === null || v === undefined ? '' : v);
        return s.replace(/[\r\n]+/g, ' ').replace(/;/g, ' ').replace(/"/g, '');
      });
      lines.push(safe.join(';'));
    }

    const csv = lines.join('\r\n');
    const bom = '\uFEFF' + csv; // BOM для Excel
    res.header('Content-Type', 'text/csv; charset=utf-8');
    res.attachment(`report_${Date.now()}.csv`);
    return res.send(bom);
  } catch (err) {
    console.error('CSV export error', err);
    return res.status(500).json({ error: 'Ошибка генерации CSV' });
  }
}


  res.json({ rows: enriched });
});

// --- Запуск ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
