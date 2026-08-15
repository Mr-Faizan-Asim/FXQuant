export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      backtest_runs: {
        Row: {
          config: Json
          created_at: string
          equity: Json
          horizon: number
          id: string
          metrics: Json
          pair: string
          timeframe: string
          updated_at: string
          user_id: string
        }
        Insert: {
          config?: Json
          created_at?: string
          equity?: Json
          horizon: number
          id?: string
          metrics?: Json
          pair: string
          timeframe: string
          updated_at?: string
          user_id: string
        }
        Update: {
          config?: Json
          created_at?: string
          equity?: Json
          horizon?: number
          id?: string
          metrics?: Json
          pair?: string
          timeframe?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      paper_accounts: {
        Row: {
          balance: number
          created_at: string
          id: string
          max_daily_loss_pct: number
          max_open_trades: number
          risk_per_trade_pct: number
          starting_balance: number
          updated_at: string
          user_id: string
        }
        Insert: {
          balance?: number
          created_at?: string
          id?: string
          max_daily_loss_pct?: number
          max_open_trades?: number
          risk_per_trade_pct?: number
          starting_balance?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          balance?: number
          created_at?: string
          id?: string
          max_daily_loss_pct?: number
          max_open_trades?: number
          risk_per_trade_pct?: number
          starting_balance?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      paper_positions: {
        Row: {
          account_id: string
          created_at: string
          entry: number
          id: string
          opened_at: string
          pair: string
          side: string
          stop_loss: number | null
          take_profit: number | null
          units: number
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id: string
          created_at?: string
          entry: number
          id?: string
          opened_at?: string
          pair: string
          side: string
          stop_loss?: number | null
          take_profit?: number | null
          units: number
          updated_at?: string
          user_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          entry?: number
          id?: string
          opened_at?: string
          pair?: string
          side?: string
          stop_loss?: number | null
          take_profit?: number | null
          units?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "paper_positions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "paper_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      paper_trades: {
        Row: {
          account_id: string
          closed_at: string
          created_at: string
          entry: number
          exit: number
          id: string
          opened_at: string
          pair: string
          pnl: number
          side: string
          stop_loss: number | null
          take_profit: number | null
          units: number
          user_id: string
        }
        Insert: {
          account_id: string
          closed_at?: string
          created_at?: string
          entry: number
          exit: number
          id?: string
          opened_at: string
          pair: string
          pnl: number
          side: string
          stop_loss?: number | null
          take_profit?: number | null
          units: number
          user_id: string
        }
        Update: {
          account_id?: string
          closed_at?: string
          created_at?: string
          entry?: number
          exit?: number
          id?: string
          opened_at?: string
          pair?: string
          pnl?: number
          side?: string
          stop_loss?: number | null
          take_profit?: number | null
          units?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "paper_trades_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "paper_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      predictions: {
        Row: {
          action: string
          actual_direction: string | null
          confidence: number
          correct: boolean | null
          created_at: string
          direction: string
          disagreement: number
          entry_price: number
          evaluated_at: string | null
          exit_price: number | null
          expires_at: string
          horizon: number
          id: string
          models: Json
          pair: string
          predicted_at: string
          prob_down: number
          prob_neutral: number
          prob_up: number
          return_pips: number | null
          status: string
          stop_loss: number | null
          take_profit: number | null
          timeframe: string
          updated_at: string
          user_id: string
        }
        Insert: {
          action: string
          actual_direction?: string | null
          confidence?: number
          correct?: boolean | null
          created_at?: string
          direction: string
          disagreement?: number
          entry_price: number
          evaluated_at?: string | null
          exit_price?: number | null
          expires_at: string
          horizon: number
          id?: string
          models?: Json
          pair: string
          predicted_at?: string
          prob_down: number
          prob_neutral: number
          prob_up: number
          return_pips?: number | null
          status?: string
          stop_loss?: number | null
          take_profit?: number | null
          timeframe: string
          updated_at?: string
          user_id: string
        }
        Update: {
          action?: string
          actual_direction?: string | null
          confidence?: number
          correct?: boolean | null
          created_at?: string
          direction?: string
          disagreement?: number
          entry_price?: number
          evaluated_at?: string | null
          exit_price?: number | null
          expires_at?: string
          horizon?: number
          id?: string
          models?: Json
          pair?: string
          predicted_at?: string
          prob_down?: number
          prob_neutral?: number
          prob_up?: number
          return_pips?: number | null
          status?: string
          stop_loss?: number | null
          take_profit?: number | null
          timeframe?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          id: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
