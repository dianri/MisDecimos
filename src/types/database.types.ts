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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      audit_events: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          metadata: Json
          percentage: number | null
          target_user_id: string | null
          ticket_id: string | null
        }
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          metadata?: Json
          percentage?: number | null
          target_user_id?: string | null
          ticket_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          metadata?: Json
          percentage?: number | null
          target_user_id?: string | null
          ticket_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_events_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_events_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      autofirma_sessions: {
        Row: {
          created_at: string
          dat: string
          id: string
        }
        Insert: {
          created_at?: string
          dat: string
          id: string
        }
        Update: {
          created_at?: string
          dat?: string
          id?: string
        }
        Relationships: []
      }
      draw_templates: {
        Row: {
          created_at: string
          default_price: number
          draw_type: string
          id: string
          is_active: boolean
          name: string
          overlay_config: Json
          template_image_url: string | null
          year: number
        }
        Insert: {
          created_at?: string
          default_price?: number
          draw_type: string
          id?: string
          is_active?: boolean
          name: string
          overlay_config?: Json
          template_image_url?: string | null
          year: number
        }
        Update: {
          created_at?: string
          default_price?: number
          draw_type?: string
          id?: string
          is_active?: boolean
          name?: string
          overlay_config?: Json
          template_image_url?: string | null
          year?: number
        }
        Relationships: []
      }
      notifications: {
        Row: {
          action_url: string | null
          body: string
          created_at: string
          id: string
          is_read: boolean
          metadata: Json
          ticket_id: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          action_url?: string | null
          body: string
          created_at?: string
          id?: string
          is_read?: boolean
          metadata?: Json
          ticket_id?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          action_url?: string | null
          body?: string
          created_at?: string
          id?: string
          is_read?: boolean
          metadata?: Json
          ticket_id?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ownership_shares: {
        Row: {
          created_at: string
          custom_label: string | null
          id: string
          percentage: number
          prize_paid_confirmed: boolean
          prize_paid_confirmed_at: string | null
          prize_payout_requested_at: string | null
          prize_payout_requested_by: string | null
          role: string
          shared_at: string | null
          status: string
          ticket_id: string
          updated_at: string
          user_id: string
          waiver_requested: boolean
          waiver_requested_at: string | null
        }
        Insert: {
          created_at?: string
          custom_label?: string | null
          id?: string
          percentage: number
          prize_paid_confirmed?: boolean
          prize_paid_confirmed_at?: string | null
          prize_payout_requested_at?: string | null
          prize_payout_requested_by?: string | null
          role: string
          shared_at?: string | null
          status?: string
          ticket_id: string
          updated_at?: string
          user_id: string
          waiver_requested?: boolean
          waiver_requested_at?: string | null
        }
        Update: {
          created_at?: string
          custom_label?: string | null
          id?: string
          percentage?: number
          prize_paid_confirmed?: boolean
          prize_paid_confirmed_at?: string | null
          prize_payout_requested_at?: string | null
          prize_payout_requested_by?: string | null
          role?: string
          shared_at?: string | null
          status?: string
          ticket_id?: string
          updated_at?: string
          user_id?: string
          waiver_requested?: boolean
          waiver_requested_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ownership_shares_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ownership_shares_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pending_invites: {
        Row: {
          accepted_at: string | null
          accepted_by_user_id: string | null
          created_at: string
          created_by: string
          custom_label: string | null
          id: string
          invite_token: string
          label: string | null
          percentage: number
          regenerated_from: string | null
          shared_at: string | null
          short_code: string
          status: string
          ticket_id: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by_user_id?: string | null
          created_at?: string
          created_by: string
          custom_label?: string | null
          id?: string
          invite_token?: string
          label?: string | null
          percentage: number
          regenerated_from?: string | null
          shared_at?: string | null
          short_code: string
          status?: string
          ticket_id: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by_user_id?: string | null
          created_at?: string
          created_by?: string
          custom_label?: string | null
          id?: string
          invite_token?: string
          label?: string | null
          percentage?: number
          regenerated_from?: string | null
          shared_at?: string | null
          short_code?: string
          status?: string
          ticket_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pending_invites_accepted_by_user_id_fkey"
            columns: ["accepted_by_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pending_invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pending_invites_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          deleted_at: string | null
          deletion_requested_at: string | null
          display_name: string | null
          email: string | null
          id: string
          phone: string | null
          push_enabled: boolean
          terms_accepted_at: string | null
          terms_version: string | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          deleted_at?: string | null
          deletion_requested_at?: string | null
          display_name?: string | null
          email?: string | null
          id: string
          phone?: string | null
          push_enabled?: boolean
          terms_accepted_at?: string | null
          terms_version?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          deleted_at?: string | null
          deletion_requested_at?: string | null
          display_name?: string | null
          email?: string | null
          id?: string
          phone?: string | null
          push_enabled?: boolean
          terms_accepted_at?: string | null
          terms_version?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      share_owner_notes: {
        Row: {
          created_at: string
          id: string
          note: string
          owner_id: string
          target_id: string
          target_type: string
          ticket_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          note: string
          owner_id?: string
          target_id: string
          target_type: string
          ticket_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string
          owner_id?: string
          target_id?: string
          target_type?: string
          ticket_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "share_owner_notes_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          app_version: string | null
          category: string
          created_at: string
          id: string
          message: string
          subject: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          app_version?: string | null
          category: string
          created_at?: string
          id?: string
          message: string
          subject: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          app_version?: string | null
          category?: string
          created_at?: string
          id?: string
          message?: string
          subject?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      tester_signups: {
        Row: {
          attempts: number
          created_at: string
          email: string
          id: string
          ip_hash: string | null
          last_attempt_at: string
          name: string | null
          user_agent: string | null
        }
        Insert: {
          attempts?: number
          created_at?: string
          email: string
          id?: string
          ip_hash?: string | null
          last_attempt_at?: string
          name?: string | null
          user_agent?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string
          email?: string
          id?: string
          ip_hash?: string | null
          last_attempt_at?: string
          name?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      ticket_archive_hides: {
        Row: {
          hidden_at: string
          ticket_id: string
          user_id: string
        }
        Insert: {
          hidden_at?: string
          ticket_id: string
          user_id: string
        }
        Update: {
          hidden_at?: string
          ticket_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_archive_hides_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ticket_archive_hides_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_certifications: {
        Row: {
          cert_issuer: string
          cert_method: string
          cert_serial: string
          custodian_name: string
          custodian_nif: string
          custodian_user_id: string
          id: string
          payload_sha256: string
          photo_path: string
          photo_sha256: string
          signature_b64: string
          signed_at: string
          status: string
          ticket_id: string
          verification_code: string
        }
        Insert: {
          cert_issuer: string
          cert_method: string
          cert_serial: string
          custodian_name: string
          custodian_nif: string
          custodian_user_id: string
          id?: string
          payload_sha256: string
          photo_path: string
          photo_sha256: string
          signature_b64: string
          signed_at?: string
          status?: string
          ticket_id: string
          verification_code: string
        }
        Update: {
          cert_issuer?: string
          cert_method?: string
          cert_serial?: string
          custodian_name?: string
          custodian_nif?: string
          custodian_user_id?: string
          id?: string
          payload_sha256?: string
          photo_path?: string
          photo_sha256?: string
          signature_b64?: string
          signed_at?: string
          status?: string
          ticket_id?: string
          verification_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_certifications_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: true
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_handwritten_signatures: {
        Row: {
          full_name: string
          id: string
          nif: string
          participation_id: string | null
          phone: string
          photo_path: string | null
          photo_sha256: string | null
          signature_image_b64: string
          signature_sha256: string
          signed_at: string
          signer_role: string
          signer_user_id: string
          ticket_id: string
          user_agent: string | null
          verification_code: string
        }
        Insert: {
          full_name: string
          id?: string
          nif: string
          participation_id?: string | null
          phone: string
          photo_path?: string | null
          photo_sha256?: string | null
          signature_image_b64: string
          signature_sha256: string
          signed_at?: string
          signer_role: string
          signer_user_id: string
          ticket_id: string
          user_agent?: string | null
          verification_code: string
        }
        Update: {
          full_name?: string
          id?: string
          nif?: string
          participation_id?: string | null
          phone?: string
          photo_path?: string | null
          photo_sha256?: string | null
          signature_image_b64?: string
          signature_sha256?: string
          signed_at?: string
          signer_role?: string
          signer_user_id?: string
          ticket_id?: string
          user_agent?: string | null
          verification_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_handwritten_signatures_participation_id_fkey"
            columns: ["participation_id"]
            isOneToOne: false
            referencedRelation: "ownership_shares"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ticket_handwritten_signatures_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_legal_events: {
        Row: {
          actor_name: string
          actor_nif: string | null
          actor_user_id: string
          cert_issuer: string | null
          cert_method: string | null
          cert_serial: string | null
          created_at: string
          event_type: string
          id: string
          metadata: Json
          participation_id: string | null
          payload_sha256: string
          share_amount: number | null
          share_percentage: number | null
          signature_b64: string | null
          ticket_id: string
        }
        Insert: {
          actor_name: string
          actor_nif?: string | null
          actor_user_id: string
          cert_issuer?: string | null
          cert_method?: string | null
          cert_serial?: string | null
          created_at?: string
          event_type: string
          id?: string
          metadata?: Json
          participation_id?: string | null
          payload_sha256: string
          share_amount?: number | null
          share_percentage?: number | null
          signature_b64?: string | null
          ticket_id: string
        }
        Update: {
          actor_name?: string
          actor_nif?: string | null
          actor_user_id?: string
          cert_issuer?: string | null
          cert_method?: string | null
          cert_serial?: string | null
          created_at?: string
          event_type?: string
          id?: string
          metadata?: Json
          participation_id?: string | null
          payload_sha256?: string
          share_amount?: number | null
          share_percentage?: number | null
          signature_b64?: string | null
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_legal_events_participation_id_fkey"
            columns: ["participation_id"]
            isOneToOne: false
            referencedRelation: "ownership_shares"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ticket_legal_events_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_user_notes: {
        Row: {
          created_at: string
          id: string
          notes: string
          ticket_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          notes: string
          ticket_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string
          ticket_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_user_notes_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      tickets: {
        Row: {
          barcode_raw: string | null
          check_source: string | null
          created_at: string
          decimo_count: number
          draw_date: string
          draw_name: string
          draw_type: string
          fraccion: string | null
          id: string
          last_checked_at: string | null
          number: string
          origin: string
          owner_id: string
          prize_amount_cents: number
          serie: string | null
          status: string
          template_id: string | null
          ticket_price: number
          updated_at: string
        }
        Insert: {
          barcode_raw?: string | null
          check_source?: string | null
          created_at?: string
          decimo_count?: number
          draw_date: string
          draw_name: string
          draw_type: string
          fraccion?: string | null
          id?: string
          last_checked_at?: string | null
          number: string
          origin?: string
          owner_id: string
          prize_amount_cents?: number
          serie?: string | null
          status?: string
          template_id?: string | null
          ticket_price?: number
          updated_at?: string
        }
        Update: {
          barcode_raw?: string | null
          check_source?: string | null
          created_at?: string
          decimo_count?: number
          draw_date?: string
          draw_name?: string
          draw_type?: string
          fraccion?: string | null
          id?: string
          last_checked_at?: string | null
          number?: string
          origin?: string
          owner_id?: string
          prize_amount_cents?: number
          serie?: string | null
          status?: string
          template_id?: string | null
          ticket_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tickets_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "draw_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      web_push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          is_active: boolean
          p256dh: string
          platform: string | null
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          is_active?: boolean
          p256dh: string
          platform?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          is_active?: boolean
          p256dh?: string
          platform?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "web_push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      push_subscriptions: {
        Row: {
          auth: string | null
          created_at: string | null
          endpoint: string | null
          id: string | null
          is_active: boolean | null
          p256dh: string | null
          platform: string | null
          updated_at: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          auth?: string | null
          created_at?: string | null
          endpoint?: string | null
          id?: string | null
          is_active?: boolean | null
          p256dh?: string | null
          platform?: string | null
          updated_at?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          auth?: string | null
          created_at?: string | null
          endpoint?: string | null
          id?: string | null
          is_active?: boolean | null
          p256dh?: string | null
          platform?: string | null
          updated_at?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "web_push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      bump_tester_signup: { Args: { p_email: string }; Returns: number }
      _audit_actor_name: { Args: { p_user_id: string }; Returns: string }
      accept_pending_invite: {
        Args: { p_code_or_token: string; p_confirm?: boolean }
        Returns: Json
      }
      app_anon_key: { Args: never; Returns: string }
      app_project_url: { Args: never; Returns: string }
      can_edit_ticket_details: { Args: { p_ticket_id: string }; Returns: boolean }
      can_view_profile: { Args: { p_profile_id: string }; Returns: boolean }
      cancel_account_deletion: { Args: never; Returns: boolean }
      cancel_all_pending_invites: {
        Args: { p_ticket_id: string }
        Returns: number
      }
      cancel_pending_invite: {
        Args: { p_invite_id: string; p_mode?: string }
        Returns: boolean
      }
      confirm_prize_payout_received: {
        Args: { p_share_id: string }
        Returns: Json
      }
      confirm_prize_received: { Args: { p_ticket_id: string }; Returns: Json }
      equalize_ticket_shares: { Args: { p_ticket_id: string }; Returns: Json }
      delete_own_ticket: {
        Args: { p_ticket_id: string; p_from_archive?: boolean }
        Returns: undefined
      }
      get_account_deletion_status: { Args: never; Returns: Json }
      request_account_deletion: { Args: never; Returns: Json }
      create_equal_split_participations: {
        Args: {
          p_owner_participates?: boolean
          p_parts_count: number
          p_ticket_id: string
        }
        Returns: Json
      }
      create_manual_participation: {
        Args: { p_label?: string; p_percentage: number; p_ticket_id: string }
        Returns: string
      }
      create_ticket: {
        Args: {
          p_barcode_raw?: string
          p_decimo_count?: number
          p_draw_date?: string
          p_draw_name?: string
          p_draw_type?: string
          p_fraccion?: string
          p_number: string
          p_origin?: string
          p_serie?: string
          p_template_id?: string
          p_ticket_price?: number
        }
        Returns: string
      }
      get_my_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          phone: string | null
          push_enabled: boolean
          terms_accepted_at: string | null
          terms_version: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_send_push_webhook_secret: { Args: never; Returns: string }
      is_ticket_owner: { Args: { p_ticket_id: string }; Returns: boolean }
      is_user_related_to_ticket: {
        Args: { p_ticket_id: string; p_user_id: string }
        Returns: boolean
      }
      mark_all_notifications_read: { Args: never; Returns: number }
      notify_custody_signed: {
        Args: {
          p_method: string
          p_ticket_id: string
          p_verification_code: string
        }
        Returns: number
      }
      record_ticket_prize_check:
        | {
            Args: {
              p_check_source: string
              p_list_status?: string
              p_prize_amount_cents: number
              p_ticket_id: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_check_source: string
              p_checked_by: string
              p_list_status: string
              p_prize_amount_cents: number
              p_ticket_id: string
            }
            Returns: Json
          }
      reject_pending_invite: {
        Args: { p_code_or_token: string }
        Returns: boolean
      }
      renounce_own_participation: {
        Args: { p_share_id: string }
        Returns: boolean
      }
      request_custody_signature: {
        Args: { p_ticket_id: string }
        Returns: boolean
      }
      request_payout_confirmation_reminder: {
        Args: { p_ticket_id: string }
        Returns: boolean
      }
      request_prize_payout_confirmation: {
        Args: { p_share_id: string }
        Returns: Json
      }
      request_share_waiver: { Args: { p_share_id: string }; Returns: boolean }
      reset_ticket_prize_simulation: {
        Args: { p_ticket_id: string }
        Returns: Json
      }
      respond_share_waiver: {
        Args: { p_accept: boolean; p_share_id: string }
        Returns: boolean
      }
      set_owner_prize_collected: {
        Args: { p_collected: boolean; p_ticket_id: string }
        Returns: Json
      }
      toggle_archive_ticket: {
        Args: { p_archive: boolean; p_ticket_id: string }
        Returns: boolean
      }
      update_ticket_details: {
        Args: {
          p_decimo_count: number
          p_draw_date: string
          p_draw_name: string
          p_draw_type: string
          p_fraccion: string
          p_number: string
          p_serie: string
          p_ticket_id: string
        }
        Returns: boolean
      }
      user_can_access_ticket: {
        Args: { p_ticket_id: string }
        Returns: boolean
      }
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
