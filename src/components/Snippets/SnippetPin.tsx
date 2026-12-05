import { useContext } from 'react';
import { SnippetsContext } from '../../store';
import Icon from '@mdi/react';
import { mdiPin, mdiPinOutline } from '@mdi/js';

interface Props {
  id: number;
  isPinned: boolean;
}

export const SnippetPin = (props: Props): JSX.Element => {
  const { toggleSnippetPin } = useContext(SnippetsContext);
  const { id, isPinned } = props;

  const toggle = () => toggleSnippetPin(id);

  return (
    <div
      role='button'
      tabIndex={0}
      aria-label={isPinned ? 'Unpin snippet' : 'Pin snippet'}
      aria-pressed={isPinned}
      onClick={toggle}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          toggle();
        }
      }}
      className='cursor-pointer'
    >
      {isPinned ? (
        <Icon path={mdiPin} size={0.8} color='#20c997' />
      ) : (
        <Icon path={mdiPinOutline} size={0.8} color='#ced4da' />
      )}
    </div>
  );
};
