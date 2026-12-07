import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import type { Shop } from '../lib/types'

type ShopState = {
  shop: Shop | null
  loading: boolean
  refresh: () => Promise<void>
}

const ShopContext = createContext<ShopState | null>(null)

export function ShopProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [shop, setShop] = useState<Shop | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    const { data } = await supabase
      .from('shops')
      .select('*')
      .eq('owner_user_id', userId)
      .maybeSingle()
    setShop((data as Shop | null) ?? null)
    setLoading(false)
  }, [userId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return <ShopContext.Provider value={{ shop, loading, refresh }}>{children}</ShopContext.Provider>
}

export function useShop(): ShopState {
  const context = useContext(ShopContext)
  if (!context) throw new Error('useShop must be used inside ShopProvider')
  return context
}
