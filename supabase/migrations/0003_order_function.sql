-- 0003_order_function: the only way an order gets created
-- Prices are read from the database, totals are computed here, never trusted from the browser.

create or replace function app.client_ip()
returns text
language plpgsql
stable
as $$
declare
  h text;
begin
  h := current_setting('request.headers', true);
  if h is null or h = '' then
    return 'unknown';
  end if;
  return coalesce(split_part(h::json ->> 'x-forwarded-for', ',', 1), 'unknown');
exception when others then
  return 'unknown';
end;
$$;

create or replace function public.create_order(
  p_shop_slug      text,
  p_customer_name  text,
  p_customer_phone text,
  p_fulfillment    text,
  p_address        text,
  p_note           text,
  p_items          jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_shop        public.shops;
  v_element     jsonb;
  v_item        public.shop_items;
  v_qty         integer;
  v_lines       jsonb := '[]'::jsonb;
  v_seen        jsonb := '{}'::jsonb;
  v_subtotal    numeric(10,2) := 0;
  v_delivery    numeric(10,2) := 0;
  v_total       numeric(10,2);
  v_order_id    uuid;
  v_order_no    bigint;
  v_name        text := trim(coalesce(p_customer_name, ''));
  v_phone       text := regexp_replace(coalesce(p_customer_phone, ''), '[^0-9+]', '', 'g');
  v_address     text := nullif(trim(coalesce(p_address, '')), '');
  v_note        text := nullif(trim(coalesce(p_note, '')), '');
  v_ip          text := app.client_ip();
  v_recent      integer;
begin
  -- ---------------------------------------------------------- validation
  if length(v_name) < 1 or length(v_name) > 80 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if length(v_phone) < 7 or length(v_phone) > 15 then
    raise exception 'invalid_phone' using errcode = 'P0001';
  end if;
  if p_fulfillment not in ('pickup', 'delivery') then
    raise exception 'invalid_fulfillment' using errcode = 'P0001';
  end if;
  if v_note is not null and length(v_note) > 300 then
    raise exception 'note_too_long' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;

  -- ---------------------------------------------------------------- shop
  select * into v_shop from public.shops where slug = lower(trim(p_shop_slug));
  if not found then
    raise exception 'shop_not_found' using errcode = 'P0001';
  end if;
  if v_shop.is_suspended then
    raise exception 'shop_suspended' using errcode = 'P0001';
  end if;
  if not v_shop.is_open then
    raise exception 'shop_closed' using errcode = 'P0001';
  end if;

  if p_fulfillment = 'delivery' then
    if not v_shop.delivery_enabled then
      raise exception 'delivery_unavailable' using errcode = 'P0001';
    end if;
    if v_address is null or length(v_address) > 300 then
      raise exception 'address_required' using errcode = 'P0001';
    end if;
    v_delivery := v_shop.delivery_fee;
  end if;

  -- --------------------------------------------------------- rate limiting
  delete from public.order_rate_limits where created_at < now() - interval '1 hour';

  select count(*) into v_recent
    from public.order_rate_limits
   where ip = v_ip and created_at > now() - interval '10 minutes';
  if v_recent >= 5 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  select count(*) into v_recent
    from public.order_rate_limits
   where shop_id = v_shop.id and created_at > now() - interval '10 minutes';
  if v_recent >= 60 then
    raise exception 'rate_limited_shop' using errcode = 'P0001';
  end if;

  -- --------------------------------------------------------- items + prices
  for v_element in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := coalesce((v_element ->> 'quantity')::int, 0);
      if v_qty < 1 or v_qty > 20 then
        raise exception 'invalid_quantity' using errcode = 'P0001';
      end if;

      select * into v_item
        from public.shop_items
       where id = (v_element ->> 'item_id')::uuid
         and shop_id = v_shop.id;
      if not found then
        raise exception 'item_not_found' using errcode = 'P0001';
      end if;
      if not v_item.is_available then
        raise exception 'item_unavailable' using errcode = 'P0001';
      end if;

      if v_seen ? v_item.id::text then
        -- same item sent twice: merge into the existing line
        v_lines := (
          select jsonb_agg(
                   case when line ->> 'item_id' = v_item.id::text
                        then jsonb_set(line, '{quantity}', to_jsonb((line ->> 'quantity')::int + v_qty))
                        else line end
                 )
            from jsonb_array_elements(v_lines) as line
        );
      else
        v_seen := v_seen || jsonb_build_object(v_item.id::text, true);
        v_lines := v_lines || jsonb_build_object(
          'item_id', v_item.id,
          'name', v_item.name,
          'emoji', v_item.emoji,
          'unit_price', v_item.price,
          'quantity', v_qty
        );
      end if;
    exception when invalid_text_representation then
      raise exception 'invalid_items' using errcode = 'P0001';
    end;
  end loop;

  -- recompute everything from database prices
  v_subtotal := (
    select coalesce(sum((line ->> 'unit_price')::numeric * (line ->> 'quantity')::int), 0)
      from jsonb_array_elements(v_lines) as line
  );
  v_total := v_subtotal + v_delivery;

  if v_shop.min_order > 0 and v_subtotal < v_shop.min_order then
    raise exception 'min_order_not_met:%', v_shop.min_order using errcode = 'P0001';
  end if;

  -- ----------------------------------------------------------------- write
  insert into public.orders (
    shop_id, customer_name, customer_phone, fulfillment, address, note,
    payment_method, subtotal, delivery_fee, total
  ) values (
    v_shop.id, v_name, v_phone, p_fulfillment, v_address, v_note,
    case when p_fulfillment = 'delivery' then 'cash_on_delivery' else 'cash_at_pickup' end,
    v_subtotal, v_delivery, v_total
  )
  returning id, order_number into v_order_id, v_order_no;

  insert into public.order_items (order_id, shop_id, item_id, name, emoji, unit_price, quantity, line_total)
  select v_order_id,
         v_shop.id,
         (line ->> 'item_id')::uuid,
         line ->> 'name',
         line ->> 'emoji',
         (line ->> 'unit_price')::numeric,
         (line ->> 'quantity')::int,
         (line ->> 'unit_price')::numeric * (line ->> 'quantity')::int
    from jsonb_array_elements(v_lines) as line;

  insert into public.order_rate_limits (shop_id, ip) values (v_shop.id, v_ip);

  return jsonb_build_object(
    'order_number', v_order_no,
    'subtotal', v_subtotal,
    'delivery_fee', v_delivery,
    'total', v_total,
    'fulfillment', p_fulfillment,
    'payment_method', case when p_fulfillment = 'delivery' then 'cash_on_delivery' else 'cash_at_pickup' end,
    'items', v_lines,
    'shop', jsonb_build_object(
      'name', v_shop.name,
      'slug', v_shop.slug,
      'whatsapp_number', v_shop.whatsapp_number,
      'address', v_shop.address
    )
  );
end;
$$;

revoke all on function public.create_order(text, text, text, text, text, text, jsonb) from public;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb) to anon, authenticated;
