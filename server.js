const express = require('express');
const cors = require('cors');
const { MercadoPagoConfig, Preference } = require('mercadopago');
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(cors());
app.use(express.json());

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

const mpPlatformClient = new MercadoPagoConfig({
  accessToken: process.env.MP_PLATFORM_ACCESS_TOKEN
});

app.get('/', (req, res) => {
  res.send('Servidor de pagos activo');
});

app.post('/crear-preferencia', async (req, res) => {
  try {
    const { localId, items, clienteDireccion, detalle, total, backUrl } = req.body;

    const { data: local, error } = await supabase
      .from('locales')
      .select('id, nombre, mp_access_token')
      .eq('id', localId)
      .single();

    if (error || !local) {
      return res.status(404).json({ error: 'Local no encontrado' });
    }

    const totalNum = Number(total);
    const comisionPlataforma = Number((totalNum * 0.04).toFixed(2));

    const mpTargetClient = local.mp_access_token
      ? new MercadoPagoConfig({ accessToken: local.mp_access_token })
      : mpPlatformClient;

    const preference = new Preference(mpTargetClient);

    const body = {
      items: items.map((item) => ({
        title: item.nombre,
        quantity: Number(item.cantidad),
        unit_price: Number(item.precio),
        currency_id: 'ARS'
      })),
      marketplace_fee: local.mp_access_token ? comisionPlataforma : undefined,
      back_urls: {
        success: backUrl || 'https://google.com',
        failure: backUrl || 'https://google.com',
        pending: backUrl || 'https://google.com'
      },
      auto_return: 'approved'
    };

    const result = await preference.create({ body });

    await supabase.from('pedidos').insert([
      {
        local_id: local.id,
        cliente_direccion: clienteDireccion || '',
        detalle: detalle || '',
        total: totalNum,
        comision_plataforma: comisionPlataforma,
        estado: 'pendiente_pago'
      }
    ]);

    res.json({
      init_point: result.init_point,
      comision_plataforma: comisionPlataforma
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear el pago' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Servidor corriendo en puerto ${PORT}`));
