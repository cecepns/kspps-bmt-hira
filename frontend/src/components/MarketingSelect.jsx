import React, { useRef } from 'react';
import AsyncSelect from 'react-select/async';
import { request } from '../utils/request';
import { API_ENDPOINTS } from '../utils/endpoints';

/**
 * Searchable AsyncSelect for Marketing / Pegawai via API (/api/users)
 */
export const MarketingSelect = ({
  value = null,
  onChange,
  placeholder = 'Ketik nama atau username marketing...',
  isClearable = true,
  isDisabled = false,
  extraOptions = [],
  className = '',
}) => {
  const debounceRef = useRef(null);

  const loadOptions = (inputValue, callback) => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(async () => {
      try {
        const searchVal = (inputValue || '').trim();
        const res = await request.get(API_ENDPOINTS.USERS.LIST, {
          search: searchVal,
          limit: 30,
          page: 1,
        });
        const matchedExtras = !searchVal
          ? extraOptions
          : extraOptions.filter((opt) =>
              opt.label.toLowerCase().includes(searchVal.toLowerCase())
            );

        if (res.success && Array.isArray(res.data)) {
          const userOptions = res.data.map((u) => ({
            value: String(u.id),
            label: `${u.nama} (${u.jabatan || 'Marketing'})`,
            user: u,
          }));
          callback([...matchedExtras, ...userOptions]);
        } else {
          callback(matchedExtras);
        }
      } catch (err) {
        console.error('Error searching marketing:', err);
        callback(extraOptions);
      }
    }, 300);
  };

  const customStyles = {
    control: (base, state) => ({
      ...base,
      minHeight: '38px',
      borderRadius: '0.75rem',
      borderColor: state.isFocused ? '#0ea5e9' : '#cbd5e1',
      boxShadow: state.isFocused ? '0 0 0 2px rgba(14, 165, 233, 0.25)' : 'none',
      fontSize: '0.75rem',
      backgroundColor: '#ffffff',
      '&:hover': {
        borderColor: state.isFocused ? '#0ea5e9' : '#94a3b8',
      },
    }),
    valueContainer: (base) => ({
      ...base,
      padding: '2px 10px',
    }),
    input: (base) => ({
      ...base,
      margin: 0,
      padding: 0,
      color: '#1e293b',
    }),
    placeholder: (base) => ({
      ...base,
      color: '#94a3b8',
    }),
    singleValue: (base) => ({
      ...base,
      color: '#0f172a',
      fontWeight: 600,
    }),
    option: (base, state) => ({
      ...base,
      fontSize: '0.75rem',
      backgroundColor: state.isSelected
        ? '#0284c7'
        : state.isFocused
        ? '#e0f2fe'
        : '#ffffff',
      color: state.isSelected ? '#ffffff' : '#1e293b',
      cursor: 'pointer',
      padding: '8px 12px',
    }),
    menuPortal: (base) => ({
      ...base,
      zIndex: 9999,
    }),
    menu: (base) => ({
      ...base,
      borderRadius: '0.75rem',
      overflow: 'hidden',
      boxShadow: '0 10px 25px -5px rgba(0,0,0,0.12), 0 8px 10px -6px rgba(0,0,0,0.08)',
      border: '1px solid #e2e8f0',
    }),
  };

  return (
    <div className={className}>
      <AsyncSelect
        cacheOptions={false}
        defaultOptions
        loadOptions={loadOptions}
        filterOption={() => true}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        isClearable={isClearable}
        isDisabled={isDisabled}
        styles={customStyles}
        menuPortalTarget={typeof document !== 'undefined' ? document.body : null}
        menuPosition="fixed"
        loadingMessage={() => 'Mencari marketing...'}
        noOptionsMessage={({ inputValue }) =>
          inputValue ? `Marketing "${inputValue}" tidak ditemukan` : 'Ketik nama atau username marketing...'
        }
      />
    </div>
  );
};
