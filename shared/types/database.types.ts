
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "audit_logs": {
                  Row: {
                    "action_type": string,"created_at": string,"id": string,"new_state": Json | null,"note": string | null,"operator_id": string,"previous_state": Json | null,"target_entity": string,"target_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action_type": string,"created_at"?: string,"id"?: string,"new_state"?: Json | null,"note"?: string | null,"operator_id": string,"previous_state"?: Json | null,"target_entity": string,"target_id": string
                  }
                  Update: {
                    "action_type"?: string,"created_at"?: string,"id"?: string,"new_state"?: Json | null,"note"?: string | null,"operator_id"?: string,"previous_state"?: Json | null,"target_entity"?: string,"target_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_logs_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"books": {
                  Row: {
                    "author": string,"category": Database["public"]['Enums']["book_category"],"cover_url": string | null,"edition": string | null,"id": string,"isbn": string | null,"publisher": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author": string,"category": Database["public"]['Enums']["book_category"],"cover_url"?: string | null,"edition"?: string | null,"id"?: string,"isbn"?: string | null,"publisher"?: string | null,"title": string
                  }
                  Update: {
                    "author"?: string,"category"?: Database["public"]['Enums']["book_category"],"cover_url"?: string | null,"edition"?: string | null,"id"?: string,"isbn"?: string | null,"publisher"?: string | null,"title"?: string
                  }
                  Relationships: [

                  ]
                },"disputes": {
                  Row: {
                    "buyer_description": string,"buyer_evidence_paths": (string)[],"created_at": string,"id": string,"initiator_id": string,"order_id": string,"reason": string,"ruled_at": string | null,"ruled_by_admin_id": string | null,"ruling": string,"seller_evidence_paths": (string)[],"seller_response": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "buyer_description": string,"buyer_evidence_paths": (string)[],"created_at"?: string,"id"?: string,"initiator_id": string,"order_id": string,"reason"?: string,"ruled_at"?: string | null,"ruled_by_admin_id"?: string | null,"ruling"?: string,"seller_evidence_paths"?: (string)[],"seller_response"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "buyer_description"?: string,"buyer_evidence_paths"?: (string)[],"created_at"?: string,"id"?: string,"initiator_id"?: string,"order_id"?: string,"reason"?: string,"ruled_at"?: string | null,"ruled_by_admin_id"?: string | null,"ruling"?: string,"seller_evidence_paths"?: (string)[],"seller_response"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "disputes_initiator_id_fkey"
      columns: ["initiator_id"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "disputes_initiator_id_fkey"
      columns: ["initiator_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "disputes_order_id_fkey"
      columns: ["order_id"]
isOneToOne: true
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "disputes_ruled_by_admin_id_fkey"
      columns: ["ruled_by_admin_id"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "disputes_ruled_by_admin_id_fkey"
      columns: ["ruled_by_admin_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"email_verification_tokens": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"token_hash": string,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"id"?: string,"token_hash": string,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"token_hash"?: string,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_verification_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_verification_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"listing_photos": {
                  Row: {
                    "listing_id": string,"position": number,"storage_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "listing_id": string,"position": number,"storage_path": string
                  }
                  Update: {
                    "listing_id"?: string,"position"?: number,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "listing_photos_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "browse_active_listings"
      referencedColumns: ["listing_id"]
    },{
      foreignKeyName: "listing_photos_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "listings"
      referencedColumns: ["id"]
    }
                  ]
                },"listings": {
                  Row: {
                    "book_id": string,"condition_description": string,"created_at": string,"id": string,"photo_declaration": boolean,"price": number,"seller_id": string,"status": Database["public"]['Enums']["listing_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "book_id": string,"condition_description": string,"created_at"?: string,"id"?: string,"photo_declaration": boolean,"price": number,"seller_id": string,"status": Database["public"]['Enums']["listing_status"],"updated_at"?: string
                  }
                  Update: {
                    "book_id"?: string,"condition_description"?: string,"created_at"?: string,"id"?: string,"photo_declaration"?: boolean,"price"?: number,"seller_id"?: string,"status"?: Database["public"]['Enums']["listing_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "listings_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "listings_seller_id_fkey"
      columns: ["seller_id"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "listings_seller_id_fkey"
      columns: ["seller_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "buyer_id": string,"cancel_reason": string | null,"cancelled_by": string | null,"closing_price": number,"confirm_deadline": string | null,"created_at": string,"delivery_type": string,"id": string,"listing_id": string,"recipient_address": string | null,"recipient_name": string,"recipient_phone": string,"review_deadline": string | null,"seller_id": string,"ship_deadline": string,"snapshot_book_author": string,"snapshot_book_category": string,"snapshot_book_cover_url": string | null,"snapshot_book_edition": string | null,"snapshot_book_isbn": string | null,"snapshot_book_publisher": string | null,"snapshot_book_title": string,"snapshot_condition": string,"status": string,"store_chain": string | null,"store_name": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "buyer_id": string,"cancel_reason"?: string | null,"cancelled_by"?: string | null,"closing_price": number,"confirm_deadline"?: string | null,"created_at"?: string,"delivery_type": string,"id"?: string,"listing_id": string,"recipient_address"?: string | null,"recipient_name": string,"recipient_phone": string,"review_deadline"?: string | null,"seller_id": string,"ship_deadline": string,"snapshot_book_author": string,"snapshot_book_category": string,"snapshot_book_cover_url"?: string | null,"snapshot_book_edition"?: string | null,"snapshot_book_isbn"?: string | null,"snapshot_book_publisher"?: string | null,"snapshot_book_title": string,"snapshot_condition": string,"status"?: string,"store_chain"?: string | null,"store_name"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "buyer_id"?: string,"cancel_reason"?: string | null,"cancelled_by"?: string | null,"closing_price"?: number,"confirm_deadline"?: string | null,"created_at"?: string,"delivery_type"?: string,"id"?: string,"listing_id"?: string,"recipient_address"?: string | null,"recipient_name"?: string,"recipient_phone"?: string,"review_deadline"?: string | null,"seller_id"?: string,"ship_deadline"?: string,"snapshot_book_author"?: string,"snapshot_book_category"?: string,"snapshot_book_cover_url"?: string | null,"snapshot_book_edition"?: string | null,"snapshot_book_isbn"?: string | null,"snapshot_book_publisher"?: string | null,"snapshot_book_title"?: string,"snapshot_condition"?: string,"status"?: string,"store_chain"?: string | null,"store_name"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_buyer_id_fkey"
      columns: ["buyer_id"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_buyer_id_fkey"
      columns: ["buyer_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_cancelled_by_fkey"
      columns: ["cancelled_by"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_cancelled_by_fkey"
      columns: ["cancelled_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "browse_active_listings"
      referencedColumns: ["listing_id"]
    },{
      foreignKeyName: "orders_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_seller_id_fkey"
      columns: ["seller_id"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_seller_id_fkey"
      columns: ["seller_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"reviews": {
                  Row: {
                    "comment": string | null,"created_at": string,"id": string,"order_id": string,"rating": number,"reviewee_id": string,"reviewer_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment"?: string | null,"created_at"?: string,"id"?: string,"order_id": string,"rating": number,"reviewee_id": string,"reviewer_id": string
                  }
                  Update: {
                    "comment"?: string | null,"created_at"?: string,"id"?: string,"order_id"?: string,"rating"?: number,"reviewee_id"?: string,"reviewer_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_reviewee_id_fkey"
      columns: ["reviewee_id"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_reviewee_id_fkey"
      columns: ["reviewee_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_reviewer_id_fkey"
      columns: ["reviewer_id"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_reviewer_id_fkey"
      columns: ["reviewer_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"shipments": {
                  Row: {
                    "id": string,"order_id": string,"picked_up_at": string | null,"shipped_at": string,"shipping_method": string,"status": string,"tracking_number": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"order_id": string,"picked_up_at"?: string | null,"shipped_at"?: string,"shipping_method": string,"status"?: string,"tracking_number": string
                  }
                  Update: {
                    "id"?: string,"order_id"?: string,"picked_up_at"?: string | null,"shipped_at"?: string,"shipping_method"?: string,"status"?: string,"tracking_number"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shipments_order_id_fkey"
      columns: ["order_id"]
isOneToOne: true
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"system_settings": {
                  Row: {
                    "confirm_deadline_hours": number,"id": string,"review_deadline_hours": number,"ship_deadline_hours": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirm_deadline_hours"?: number,"id": string,"review_deadline_hours"?: number,"ship_deadline_hours"?: number,"updated_at"?: string
                  }
                  Update: {
                    "confirm_deadline_hours"?: number,"id"?: string,"review_deadline_hours"?: number,"ship_deadline_hours"?: number,"updated_at"?: string
                  }
                  Relationships: [

                  ]
                },"users": {
                  Row: {
                    "average_rating": number | null,"deleted_at": string | null,"email": string | null,"id": string,"is_active": boolean,"is_email_verified": boolean,"nickname": string,"registered_at": string,"role": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "average_rating"?: number | null,"deleted_at"?: string | null,"email"?: string | null,"id": string,"is_active"?: boolean,"is_email_verified"?: boolean,"nickname": string,"registered_at"?: string,"role"?: string,"updated_at"?: string
                  }
                  Update: {
                    "average_rating"?: number | null,"deleted_at"?: string | null,"email"?: string | null,"id"?: string,"is_active"?: boolean,"is_email_verified"?: boolean,"nickname"?: string,"registered_at"?: string,"role"?: string,"updated_at"?: string
                  }
                  Relationships: [

                  ]
                }
          }
          Views: {
            "browse_active_listings": {
                  Row: {
                    "book_id": string,"condition_description": string,"listing_id": string,"photo_paths": (string)[] | null,"price": number,"seller_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "book_id"?: string | null,"condition_description"?: string | null,"listing_id"?: string | null,"photo_paths"?: never,"price"?: number | null,"seller_id"?: string | null
                         }
                        Update: {
                           "book_id"?: string | null,"condition_description"?: string | null,"listing_id"?: string | null,"photo_paths"?: never,"price"?: number | null,"seller_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "listings_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "listings_seller_id_fkey"
      columns: ["seller_id"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "listings_seller_id_fkey"
      columns: ["seller_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"public_reviews": {
                  Row: {
                    "comment": string | null,"created_at": string,"id": string,"rating": number,"reviewee_id": string,"reviewer_nickname": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "reviews_reviewee_id_fkey"
      columns: ["reviewee_id"]
isOneToOne: false
      referencedRelation: "public_user_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_reviewee_id_fkey"
      columns: ["reviewee_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"public_user_profiles": {
                  Row: {
                    "average_rating": number | null,"id": string,"nickname": string
                  }
                  ComputedFields: never
                  Insert: {
                           "average_rating"?: number | null,"id"?: string | null,"nickname"?: string | null
                         }
                        Update: {
                           "average_rating"?: number | null,"id"?: string | null,"nickname"?: string | null
                         }
                        Relationships: [

                  ]
                }
          }
          Functions: {
            "adjudicate_dispute_atomic":
{ Args: { "p_admin_id": string,"p_dispute_id": string,"p_ruling": string }; Returns: {
              "buyer_description": string,
"buyer_evidence_paths": (string)[],
"created_at": string,
"id": string,
"initiator_id": string,
"order_id": string,
"reason": string,
"ruled_at": string | null,
"ruled_by_admin_id": string | null,
"ruling": string,
"seller_evidence_paths": (string)[],
"seller_response": string | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "disputes"
        isOneToOne: true
        isSetofReturn: false
      } },
"append_audit_log":
{ Args: { "p_action_type": string,"p_new_state": Json,"p_note": string,"p_operator_id": string,"p_previous_state": Json,"p_target_entity": string,"p_target_id": string }; Returns: undefined
                           },
"assert_dispute_evidence_paths":
{ Args: { "p_actor_id": string,"p_minimum": number,"p_paths": (string)[] }; Returns: undefined
                           },
"cancel_order_atomic":
{ Args: { "p_actor_id": string,"p_order_id": string,"p_reason"?: string,"p_received_at": string }; Returns: {
              "buyer_id": string,
"cancel_reason": string | null,
"cancelled_by": string | null,
"closing_price": number,
"confirm_deadline": string | null,
"created_at": string,
"delivery_type": string,
"id": string,
"listing_id": string,
"recipient_address": string | null,
"recipient_name": string,
"recipient_phone": string,
"review_deadline": string | null,
"seller_id": string,
"ship_deadline": string,
"snapshot_book_author": string,
"snapshot_book_category": string,
"snapshot_book_cover_url": string | null,
"snapshot_book_edition": string | null,
"snapshot_book_isbn": string | null,
"snapshot_book_publisher": string | null,
"snapshot_book_title": string,
"snapshot_condition": string,
"status": string,
"store_chain": string | null,
"store_name": string | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "orders"
        isOneToOne: true
        isSetofReturn: false
      } },
"confirm_order_receipt_atomic":
{ Args: { "p_buyer_id": string,"p_order_id": string,"p_received_at": string }; Returns: {
              "buyer_id": string,
"cancel_reason": string | null,
"cancelled_by": string | null,
"closing_price": number,
"confirm_deadline": string | null,
"created_at": string,
"delivery_type": string,
"id": string,
"listing_id": string,
"recipient_address": string | null,
"recipient_name": string,
"recipient_phone": string,
"review_deadline": string | null,
"seller_id": string,
"ship_deadline": string,
"snapshot_book_author": string,
"snapshot_book_category": string,
"snapshot_book_cover_url": string | null,
"snapshot_book_edition": string | null,
"snapshot_book_isbn": string | null,
"snapshot_book_publisher": string | null,
"snapshot_book_title": string,
"snapshot_condition": string,
"status": string,
"store_chain": string | null,
"store_name": string | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "orders"
        isOneToOne: true
        isSetofReturn: false
      } },
"consume_email_verification_token":
{ Args: { "p_token_hash": string }; Returns: string
                           },
"create_dispute_atomic":
{ Args: { "p_buyer_id": string,"p_description": string,"p_evidence_paths": (string)[],"p_order_id": string,"p_received_at": string }; Returns: {
              "buyer_description": string,
"buyer_evidence_paths": (string)[],
"created_at": string,
"id": string,
"initiator_id": string,
"order_id": string,
"reason": string,
"ruled_at": string | null,
"ruled_by_admin_id": string | null,
"ruling": string,
"seller_evidence_paths": (string)[],
"seller_response": string | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "disputes"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_order_atomic":
{ Args: { "p_buyer_id": string,"p_delivery_type": string,"p_listing_id": string,"p_recipient_address"?: string,"p_recipient_name": string,"p_recipient_phone": string,"p_store_chain"?: string,"p_store_name"?: string }; Returns: {
              "buyer_id": string,
"cancel_reason": string | null,
"cancelled_by": string | null,
"closing_price": number,
"confirm_deadline": string | null,
"created_at": string,
"delivery_type": string,
"id": string,
"listing_id": string,
"recipient_address": string | null,
"recipient_name": string,
"recipient_phone": string,
"review_deadline": string | null,
"seller_id": string,
"ship_deadline": string,
"snapshot_book_author": string,
"snapshot_book_category": string,
"snapshot_book_cover_url": string | null,
"snapshot_book_edition": string | null,
"snapshot_book_isbn": string | null,
"snapshot_book_publisher": string | null,
"snapshot_book_title": string,
"snapshot_condition": string,
"status": string,
"store_chain": string | null,
"store_name": string | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "orders"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_user_account_data":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"grant_user_admin":
{ Args: { "p_actor_id": string,"p_target_user_id": string }; Returns: undefined
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"list_audit_logs_for_admin":
{ Args: { "p_actor_id": string,"p_page": number,"p_page_size": number }; Returns: Json
                           },
"listing_condition_description":
{ Args: { "p_input": Json }; Returns: string
                           },
"listing_create":
{ Args: { "p_actor_id": string,"p_input": Json }; Returns: Json
                           },
"listing_delist":
{ Args: { "p_actor_id": string,"p_listing_id": string }; Returns: Json
                           },
"listing_edit":
{ Args: { "p_actor_id": string,"p_input": Json,"p_listing_id": string }; Returns: Json
                           },
"listing_force_delist":
{ Args: { "p_actor_id": string,"p_listing_id": string }; Returns: Json
                           },
"listing_input_price":
{ Args: { "p_input": Json }; Returns: number
                           },
"listing_relist":
{ Args: { "p_actor_id": string,"p_input": Json,"p_listing_id": string }; Returns: Json
                           },
"listing_replace_photos":
{ Args: { "p_actor_id": string,"p_input": Json,"p_listing_id": string }; Returns: undefined
                           },
"listing_write_result":
{ Args: { "p_listing_id": string }; Returns: Json
                           },
"lock_listing_seller":
{ Args: { "p_actor_id": string,"p_require_verified": boolean }; Returns: undefined
                           },
"lock_owned_listing":
{ Args: { "p_actor_id": string,"p_listing_id": string }; Returns: {
              "book_id": string,
"condition_description": string,
"created_at": string,
"id": string,
"photo_declaration": boolean,
"price": number,
"seller_id": string,
"status": Database["public"]['Enums']["listing_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "listings"
        isOneToOne: true
        isSetofReturn: false
      } },
"mark_order_picked_up_atomic":
{ Args: { "p_buyer_id": string,"p_order_id": string }; Returns: Database["public"]['CompositeTypes']["order_fulfillment_result"]
                          SetofOptions: {
        from: "*"
        to: "order_fulfillment_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"process_expired_orders":
{ Args: Record<PropertyKey, never>; Returns: {
              "auto_cancelled_count": number,"auto_completed_count": number
            }[]
                           },
"read_order_recipient_pii_for_admin":
{ Args: { "p_actor_id": string,"p_context": string,"p_dispute_id"?: string,"p_order_id": string }; Returns: {
              "delivery_type": string,"recipient_address": string,"recipient_name": string,"recipient_phone": string,"store_chain": string,"store_name": string
            }[]
                           },
"register_user_with_verification_token":
{ Args: { "p_email": string,"p_expires_at": string,"p_nickname": string,"p_token_hash": string,"p_user_id": string }; Returns: {
              "average_rating": number | null,
"deleted_at": string | null,
"email": string | null,
"id": string,
"is_active": boolean,
"is_email_verified": boolean,
"nickname": string,
"registered_at": string,
"role": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "users"
        isOneToOne: true
        isSetofReturn: false
      } },
"respond_dispute_atomic":
{ Args: { "p_dispute_id": string,"p_evidence_paths"?: (string)[],"p_response": string,"p_seller_id": string }; Returns: {
              "buyer_description": string,
"buyer_evidence_paths": (string)[],
"created_at": string,
"id": string,
"initiator_id": string,
"order_id": string,
"reason": string,
"ruled_at": string | null,
"ruled_by_admin_id": string | null,
"ruling": string,
"seller_evidence_paths": (string)[],
"seller_response": string | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "disputes"
        isOneToOne: true
        isSetofReturn: false
      } },
"rotate_email_verification_token":
{ Args: { "p_token_hash": string,"p_user_id": string }; Returns: {
              "email": string,"expires_at": string,"nickname": string
            }[]
                           },
"set_user_active_status":
{ Args: { "p_actor_id": string,"p_is_active": boolean,"p_target_user_id": string }; Returns: {
              "average_rating": number | null,
"deleted_at": string | null,
"email": string | null,
"id": string,
"is_active": boolean,
"is_email_verified": boolean,
"nickname": string,
"registered_at": string,
"role": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "users"
        isOneToOne: true
        isSetofReturn: false
      } },
"ship_order_atomic":
{ Args: { "p_order_id": string,"p_received_at": string,"p_seller_id": string,"p_shipping_method": string,"p_tracking_number": string }; Returns: Database["public"]['CompositeTypes']["order_fulfillment_result"]
                          SetofOptions: {
        from: "*"
        to: "order_fulfillment_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"submit_review_atomic":
{ Args: { "p_comment"?: string,"p_order_id": string,"p_rating": number,"p_received_at": string,"p_reviewer_id": string }; Returns: {
              "comment": string,"created_at": string,"order_id": string,"rating": number,"review_id": string,"reviewee_id": string,"reviewer_id": string,"updated_average_rating": number
            }[]
                           },
"update_deadline_hours":
{ Args: { "p_actor_id": string,"p_hours": number,"p_kind": string }; Returns: {
              "confirm_deadline_hours": number,
"id": string,
"review_deadline_hours": number,
"ship_deadline_hours": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "system_settings"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "book_category": "LITERATURE"|"BUSINESS"|"SCIENCE"|"HUMANITIES"|"ART_DESIGN"|"COMPUTER_IT"|"LANGUAGE"|"EXAM"|"COMIC_LIGHT_NOVEL"|"LIFESTYLE"|"CHILDREN"|"OTHER","listing_status": "ACTIVE"|"LOCKED"|"SOLD"|"INACTIVE"
          }
          CompositeTypes: {
            "order_fulfillment_result": {
                        "id": string | null,"listing_id": string | null,"buyer_id": string | null,"seller_id": string | null,"closing_price": number | null,"snapshot_book_title": string | null,"snapshot_book_author": string | null,"snapshot_book_isbn": string | null,"snapshot_book_publisher": string | null,"snapshot_book_edition": string | null,"snapshot_book_category": string | null,"snapshot_book_cover_url": string | null,"snapshot_condition": string | null,"status": string | null,"delivery_type": string | null,"cancelled_by": string | null,"cancel_reason": string | null,"created_at": string | null,"updated_at": string | null,"ship_deadline": string | null,"confirm_deadline": string | null,"review_deadline": string | null,"shipment_id": string | null,"shipment_order_id": string | null,"shipping_method": string | null,"tracking_number": string | null,"shipment_status": string | null,"shipped_at": string | null,"picked_up_at": string | null
                      }
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {

          }
        },"public": {
          Enums: {
            "book_category": ["LITERATURE", "BUSINESS", "SCIENCE", "HUMANITIES", "ART_DESIGN", "COMPUTER_IT", "LANGUAGE", "EXAM", "COMIC_LIGHT_NOVEL", "LIFESTYLE", "CHILDREN", "OTHER"],"listing_status": ["ACTIVE", "LOCKED", "SOLD", "INACTIVE"]
          }
        }
} as const
