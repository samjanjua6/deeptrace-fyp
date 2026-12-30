"use client";

import React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

interface SsoFederationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Single sign-on has no real provider behind it yet: the server only returns placeholder
 * addresses (see initiate_sso), so this says so instead of sending people there.
 */
export function SsoFederationModal({ isOpen, onClose }: SsoFederationModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Single sign-on" maxWidth="sm">
      <p className="font-sans text-sm text-ink-700 leading-relaxed">
        Single sign-on is not set up yet. Please sign in with your email and password.
      </p>
      <div className="mt-5 flex justify-end">
        <Button type="button" onClick={onClose}>
          OK
        </Button>
      </div>
    </Modal>
  );
}
