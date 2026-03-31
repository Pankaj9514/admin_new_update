"use client";

import React, { useMemo, useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Category } from '@/lib/database';

interface EditCategoryModalProps {
  category: Category | null;
  existingRoleTags?: string[];
  open: boolean;
  onClose: () => void;
  onSave: (category: Partial<Category>) => void;
  loading?: boolean;
}

export default function EditCategoryModal({
  category,
  existingRoleTags = [],
  open,
  onClose,
  onSave,
  loading,
}: EditCategoryModalProps) {
  const [formData, setFormData] = useState<Partial<Category>>({});
  const [isRoleTagMenuOpen, setIsRoleTagMenuOpen] = useState(false);

  useEffect(() => {
    if (category) {
      setFormData({ ...category });
    } else {
      setFormData({
        name: '',
        description: '',
        status: 'active',
      });
    }
    setIsRoleTagMenuOpen(false);
  }, [category, open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  const roleTagOptions = useMemo(
    () =>
      Array.from(
        new Set(
          existingRoleTags
            .map((tag) => tag.trim())
            .filter((tag) => tag.length > 0),
        ),
      ),
    [existingRoleTags],
  );

  const roleTagQuery = (formData.name || '').trim().toLowerCase();
  const roleTagName = (formData.name || '').trim();
  const filteredRoleTags = useMemo(() => {
    if (!roleTagQuery) return roleTagOptions.slice(0, 12);
    return roleTagOptions
      .filter((tag) => tag.toLowerCase().includes(roleTagQuery))
      .slice(0, 12);
  }, [roleTagOptions, roleTagQuery]);
  const hasExactRoleTagMatch = roleTagOptions.some((tag) => tag.toLowerCase() === roleTagQuery);
  const canCreateNewRoleTag = roleTagName.length > 0 && !hasExactRoleTagMatch;

  const isNew = !category;
  const shouldShowSuggestions = roleTagOptions.length > 0 || roleTagName.length > 0;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isNew ? 'Add Role Tag' : 'Edit Role Tag'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          <div className="space-y-2">
            <Label htmlFor="name">Role Tag Name</Label>
            <div className="relative">
              <Input
                id="name"
                value={formData.name || ''}
                onFocus={() => setIsRoleTagMenuOpen(true)}
                onBlur={() => {
                  window.setTimeout(() => setIsRoleTagMenuOpen(false), 120);
                }}
                onChange={(e) => {
                  setFormData({ ...formData, name: e.target.value });
                  setIsRoleTagMenuOpen(true);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setIsRoleTagMenuOpen(false);
                  }
                }}
                placeholder="Enter role tag name"
                required
              />
              {shouldShowSuggestions && isRoleTagMenuOpen && (
                <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg">
                  <div className="max-h-52 overflow-y-auto py-1">
                    {filteredRoleTags.length > 0 && (
                      <>
                        <p className="px-3 py-1 text-xs font-semibold text-gray-500">Existing role tags</p>
                        {filteredRoleTags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onMouseDown={(event) => {
                              event.preventDefault();
                              setFormData({ ...formData, name: tag });
                              setIsRoleTagMenuOpen(false);
                            }}
                            className="block w-full px-3 py-2 text-left text-sm text-gray-700 transition hover:bg-gray-50"
                          >
                            {tag}
                          </button>
                        ))}
                      </>
                    )}
                    {canCreateNewRoleTag && (
                      <>
                        <p className="px-3 py-1 text-xs font-semibold text-gray-500">Create new</p>
                        <button
                          type="button"
                          onMouseDown={(event) => {
                            event.preventDefault();
                            setFormData({ ...formData, name: roleTagName });
                            setIsRoleTagMenuOpen(false);
                          }}
                          className="block w-full px-3 py-2 text-left text-sm font-medium text-[#ea580b] transition hover:bg-orange-50"
                        >
                          Create role tag "{roleTagName}"
                        </button>
                      </>
                    )}
                    {filteredRoleTags.length === 0 && !canCreateNewRoleTag && (
                      <p className="px-3 py-2 text-sm text-gray-500">No role tags found.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
            {isNew && (
              <p className="text-xs text-muted-foreground">
                Type to see existing role tags, or enter a new one.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              value={formData.description || ''}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Describe when this role tag should be used"
              rows={3}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="status">Status</Label>
            <Select
              value={formData.status || 'active'}
              onValueChange={(value) => setFormData({ ...formData, status: value })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? 'Saving...' : isNew ? 'Create Role Tag' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
