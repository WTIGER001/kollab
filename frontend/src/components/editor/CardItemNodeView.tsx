import { NodeViewWrapper, NodeViewContent } from '@tiptap/react';
import { Box, IconButton } from '@mui/material';
import { Trash2 } from 'lucide-react';
import { useIsEditable } from '../../hooks/useIsEditable';

export const CardItemNodeView = (props: any) => {
  const { editor, deleteNode } = props;
  const isEditable = useIsEditable(editor);

  return (
    <NodeViewWrapper className="card-item-wrapper" style={{ display: 'flex', flexDirection: 'column' }}>
      <Box 
        sx={{ 
          position: 'relative',
          border: "var(--border-width) var(--border-style) var(--border-color)",
          borderRadius: "var(--border-radius-card)",
          bgcolor: "var(--panel-color)",
          p: 2,
          flexGrow: 1,
          transition: "box-shadow 0.2s",
          "&:hover, &:focus-within": {
            borderColor: "var(--primary-color)",
            boxShadow: "var(--shadow-elevation)",
            "& .card-delete-btn": {
              opacity: 1
            }
          }
        }}
      >
        {isEditable && (
          <IconButton 
            className="card-delete-btn"
            size="small" 
            onClick={deleteNode} 
            color="error" 
            title="Delete card"
            sx={{ 
              position: 'absolute', 
              top: 8, 
              right: 8, 
              opacity: 0,
              transition: 'opacity 0.2s',
              bgcolor: 'var(--bg-color)',
              '&:hover': { bgcolor: 'var(--bg-color)', filter: 'brightness(0.9)' }
            }}
          >
            <Trash2 size={14} />
          </IconButton>
        )}
        <NodeViewContent />
      </Box>
    </NodeViewWrapper>
  );
};
